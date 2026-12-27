-- Final-state reference contracts, not historical execution assertions.
WITH expected AS (SELECT * FROM jsonb_to_recordset('[
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_campaign_staging_intents.normalized_value_hash_version",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "normalized_value_hash_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_outreach_eligibility.contact_business_link_decision_id",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "contact_business_link_decision_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_outreach_eligibility.contact_business_link_revision",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "contact_business_link_revision",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_outreach_eligibility.normalized_value_hash_version",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "normalized_value_hash_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_campaign_staging_intents.contact_id",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_campaign_staging_intents.contact_business_link_decision_id",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "contact_business_link_decision_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_campaign_staging_intents.contact_business_link_revision",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "contact_business_link_revision",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "columns",
  "key": "sfp_campaign_staging_intents.normalized_value_hash",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "normalized_value_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "idx",
  "key": "sfp_outreach_eligibility.sfp_outreach_eligibility_contact_idx",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_eligibility_contact_idx",
   "d": "public.sfp_outreach_eligibility USING btree (contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "idx",
  "key": "sfp_outreach_eligibility.sfp_outreach_eligibility_link_decision_idx",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_eligibility_link_decision_idx",
   "d": "public.sfp_outreach_eligibility USING btree (contact_business_link_decision_id)",
   "ok": true
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "idx",
  "key": "sfp_campaign_staging_intents.sfp_campaign_staging_intents_contact_idx",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "sfp_campaign_staging_intents_contact_idx",
   "d": "public.sfp_campaign_staging_intents USING btree (contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "idx",
  "key": "sfp_campaign_staging_intents.sfp_campaign_staging_intents_link_decision_idx",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "sfp_campaign_staging_intents_link_decision_idx",
   "d": "public.sfp_campaign_staging_intents USING btree (contact_business_link_decision_id)",
   "ok": true
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "cons",
  "key": "sfp_outreach_eligibility.sfp_outreach_eligibility_contact_id_fkey",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_eligibility_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "cons",
  "key": "sfp_outreach_eligibility.sfp_outreach_eligibility_source_ref_one_of_chk",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_eligibility_source_ref_one_of_chk",
   "d": "CHECK (((source_kind IS NULL) OR ((source_kind = ''free''::text) AND (candidate_id IS NOT NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''paid''::text) AND (paid_candidate_evidence_id IS NOT NULL) AND (candidate_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''contact''::text) AND (contact_id IS NOT NULL) AND (candidate_id IS NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_business_link_decision_id IS NOT NULL) AND (contact_business_link_revision IS NOT NULL) AND (normalized_value_hash IS NOT NULL) AND (normalized_value_hash_version IS NOT NULL) AND (normalized_value_hash_version = ANY (ARRAY[0, 1])))))",
   "ok": true
  }
 },
 {
  "tag": "0309_sfp_verified_contact_source",
  "kind": "cons",
  "key": "sfp_campaign_staging_intents.sfp_campaign_staging_intents_source_ref_one_of_chk",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "sfp_campaign_staging_intents_source_ref_one_of_chk",
   "d": "CHECK ((((source_kind = ''free''::text) AND (candidate_id IS NOT NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''paid''::text) AND (paid_candidate_evidence_id IS NOT NULL) AND (candidate_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''contact''::text) AND (contact_id IS NOT NULL) AND (candidate_id IS NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_business_link_decision_id IS NOT NULL) AND (contact_business_link_revision IS NOT NULL) AND (normalized_value_hash IS NOT NULL) AND (normalized_value_hash_version IS NOT NULL) AND (normalized_value_hash_version = ANY (ARRAY[0, 1])))))",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "tables",
  "key": "sfp_named_email_eligibility_reviews",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.eligibility_id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "eligibility_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.decision",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "decision",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.reviewer_id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "reviewer_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.reason",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.idempotency_key",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "idempotency_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.expected_updated_at",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "expected_updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.policy_document_id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "policy_document_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.policy_document_hash",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "policy_document_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.validation_operation_id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "validation_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.source_kind",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.source_reference_id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "source_reference_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.contact_business_link_decision_id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "contact_business_link_decision_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.contact_business_link_revision",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "contact_business_link_revision",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.normalized_value_hash",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "normalized_value_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.normalized_value_hash_version",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "normalized_value_hash_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.validation_expires_at",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "validation_expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.id",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "columns",
  "key": "sfp_named_email_eligibility_reviews.created_at",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "idx",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_reviews_eligibility_idx",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_reviews_eligibility_idx",
   "d": "public.sfp_named_email_eligibility_reviews USING btree (eligibility_id, created_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "idx",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_reviews_snapshot_uidx",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_reviews_snapshot_uidx",
   "d": "UNIQUE public.sfp_named_email_eligibility_reviews USING btree (eligibility_id, expected_updated_at)",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_decision_check",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_decision_check",
   "d": "CHECK ((decision = ANY (ARRAY[''approved''::text, ''rejected''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_reason_check",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_reason_check",
   "d": "CHECK (((length(btrim(reason)) >= 8) AND (length(btrim(reason)) <= 2000)))",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_source_kind_check",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_source_kind_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''free''::text, ''paid''::text, ''contact''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility__normalized_value_hash_versio_check",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility__normalized_value_hash_versio_check",
   "d": "CHECK ((normalized_value_hash_version = ANY (ARRAY[0, 1])))",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_check",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_check",
   "d": "CHECK ((((source_kind = ''contact''::text) AND (contact_business_link_decision_id IS NOT NULL) AND (contact_business_link_revision IS NOT NULL)) OR ((source_kind = ANY (ARRAY[''free''::text, ''paid''::text])) AND (contact_business_link_decision_id IS NULL) AND (contact_business_link_revision IS NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_pkey",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_idempotency_key_key",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_idempotency_key_key",
   "d": "UNIQUE (idempotency_key)",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_eligibility_id_fkey",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_eligibility_id_fkey",
   "d": "FOREIGN KEY (eligibility_id) REFERENCES sfp_outreach_eligibility(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_reviews_policy_document_id_fkey",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_reviews_policy_document_id_fkey",
   "d": "FOREIGN KEY (policy_document_id) REFERENCES sfp_outreach_policy_documents(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_review_validation_operation_id_fkey",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_review_validation_operation_id_fkey",
   "d": "FOREIGN KEY (validation_operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "cons",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_eligibility_r_contact_business_link_decisi_fkey",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_eligibility_r_contact_business_link_decisi_fkey",
   "d": "FOREIGN KEY (contact_business_link_decision_id) REFERENCES contact_business_link_decisions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "func",
  "key": "sfp_named_email_reviews_append_only().sfp_named_email_reviews_append_only",
  "expected": {
   "n": "sfp_named_email_reviews_append_only",
   "t": "sfp_named_email_reviews_append_only()",
   "d": "6f7d452fc0d6852e9f1db722a624a980"
  }
 },
 {
  "tag": "0310_sfp_named_email_eligibility_review",
  "kind": "trig",
  "key": "sfp_named_email_eligibility_reviews.sfp_named_email_reviews_append_only_trg",
  "expected": {
   "t": "sfp_named_email_eligibility_reviews",
   "n": "sfp_named_email_reviews_append_only_trg",
   "d": "CREATE TRIGGER sfp_named_email_reviews_append_only_trg BEFORE DELETE OR UPDATE ON public.sfp_named_email_eligibility_reviews FOR EACH ROW EXECUTE FUNCTION sfp_named_email_reviews_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0311_sfp_provider_operation_costs",
  "kind": "columns",
  "key": "provider_operations.unit_price_micros",
  "expected": {
   "t": "provider_operations",
   "n": "unit_price_micros",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0311_sfp_provider_operation_costs",
  "kind": "columns",
  "key": "provider_operations.settled_cost_micros",
  "expected": {
   "t": "provider_operations",
   "n": "settled_cost_micros",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0311_sfp_provider_operation_costs",
  "kind": "idx",
  "key": "provider_operations.provider_operations_sfp_cost_idx",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_sfp_cost_idx",
   "d": "public.provider_operations USING btree (provider, created_at) WHERE (purpose ~~ ''sfp_%''::text)",
   "ok": true
  }
 },
 {
  "tag": "0311_sfp_provider_operation_costs",
  "kind": "cons",
  "key": "provider_operations.provider_operations_unit_price_nonnegative_chk",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_unit_price_nonnegative_chk",
   "d": "CHECK (((unit_price_micros IS NULL) OR (unit_price_micros >= 0)))",
   "ok": true
  }
 },
 {
  "tag": "0311_sfp_provider_operation_costs",
  "kind": "cons",
  "key": "provider_operations.provider_operations_settled_cost_nonnegative_chk",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_settled_cost_nonnegative_chk",
   "d": "CHECK (((settled_cost_micros IS NULL) OR (settled_cost_micros >= 0)))",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "tables",
  "key": "contact_business_system_link_evidence",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.decision_key",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "decision_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.contact_id",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.business_id",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.source_link_id",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "source_link_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.rule_version",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "rule_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.facts_hash",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "facts_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.facts",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "facts",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.id",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.source_entity_id",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "source_entity_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.created_at",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "columns",
  "key": "contact_business_link_decisions.system_evidence_id",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "system_evidence_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "idx",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_subject_idx",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_subject_idx",
   "d": "public.contact_business_system_link_evidence USING btree (contact_id, business_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_source_link_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_source_link_id_fkey",
   "d": "FOREIGN KEY (source_link_id) REFERENCES canonical_source_links(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_source_entity_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_source_entity_id_fkey",
   "d": "FOREIGN KEY (source_entity_id) REFERENCES sunbiz_entities(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_pkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_decision_key_key",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_decision_key_key",
   "d": "UNIQUE (decision_key)",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_contact_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_business_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "func",
  "key": "enforce_reviewed_contact_business_link().enforce_reviewed_contact_business_link",
  "expected": {
   "n": "enforce_reviewed_contact_business_link",
   "t": "enforce_reviewed_contact_business_link()",
   "d": "048173e2d19b863ceeedcf574570125d"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "func",
  "key": "cro02_system_link_evidence_append_only().cro02_system_link_evidence_append_only",
  "expected": {
   "n": "cro02_system_link_evidence_append_only",
   "t": "cro02_system_link_evidence_append_only()",
   "d": "1df6de70ec9bdcfcfee698a7e69fded4"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "trig",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_append_only",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_append_only",
   "d": "CREATE TRIGGER contact_business_system_link_evidence_append_only BEFORE DELETE OR UPDATE ON public.contact_business_system_link_evidence FOR EACH ROW EXECUTE FUNCTION cro02_system_link_evidence_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0312_contact_business_system_links",
  "kind": "trig",
  "key": "contact_business_link_decisions.contact_business_link_review_contract",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "contact_business_link_review_contract",
   "d": "CREATE TRIGGER contact_business_link_review_contract BEFORE INSERT OR UPDATE ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION enforce_reviewed_contact_business_link()",
   "ok": "O"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "tables",
  "key": "sfp_runtime_owner_authority",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "tables",
  "key": "sfp_runtime_job_leases",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "tables",
  "key": "sfp_provider_usage_reconciliations",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.deployment_identity",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "deployment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.environment_identity",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "environment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.artifact_sha",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "artifact_sha",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.queue_topology_hash",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "queue_topology_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.owner_epoch",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "owner_epoch",
   "typ": "bigint",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.owner_token",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "owner_token",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.lease_expires_at",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.revoked_at",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.authority_key",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "authority_key",
   "typ": "text",
   "nn": true,
   "def": "08a1659796ad514d1cc013f915616c20"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_owner_authority.updated_at",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.operation_id",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "operation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.deployment_identity",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "deployment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.environment_identity",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "environment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.artifact_sha",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "artifact_sha",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.process_identity",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "process_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.owner_epoch",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "owner_epoch",
   "typ": "bigint",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.owner_token",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "owner_token",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.operation_claim_token",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "operation_claim_token",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.lease_expires_at",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.revoked_at",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.created_at",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_runtime_job_leases.updated_at",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.provider_usage_quantity",
  "expected": {
   "t": "provider_operations",
   "n": "provider_usage_quantity",
   "typ": "numeric",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.settled_units",
  "expected": {
   "t": "provider_operations",
   "n": "settled_units",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.unit_price_unit",
  "expected": {
   "t": "provider_operations",
   "n": "unit_price_unit",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.runtime_owner_epoch",
  "expected": {
   "t": "provider_operations",
   "n": "runtime_owner_epoch",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.runtime_owner_token",
  "expected": {
   "t": "provider_operations",
   "n": "runtime_owner_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.provider_request_id",
  "expected": {
   "t": "provider_operations",
   "n": "provider_request_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.provider_usage_unit",
  "expected": {
   "t": "provider_operations",
   "n": "provider_usage_unit",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.provider_usage_status",
  "expected": {
   "t": "provider_operations",
   "n": "provider_usage_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_operations.provider_usage_reconciled_at",
  "expected": {
   "t": "provider_operations",
   "n": "provider_usage_reconciled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "provider_attempts.dispatch_marked_at",
  "expected": {
   "t": "provider_attempts",
   "n": "dispatch_marked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_stage_runs.billing_unknown_count",
  "expected": {
   "t": "sfp_stage_runs",
   "n": "billing_unknown_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_classification_runs.billing_unknown_count",
  "expected": {
   "t": "sfp_classification_runs",
   "n": "billing_unknown_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.provider",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "provider",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.provider_request_id",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "provider_request_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.operation_id",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "operation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.usage_unit",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "usage_unit",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.reconciliation_source",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "reconciliation_source",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.result_hash",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "result_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.id",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.usage_status",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "usage_status",
   "typ": "text",
   "nn": true,
   "def": "01ef3e7e55bf7555349ed3a07036fcb6"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.created_at",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.updated_at",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.usage_quantity",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "usage_quantity",
   "typ": "numeric",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "idx",
  "key": "sfp_runtime_job_leases.sfp_runtime_job_leases_owner_idx",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "sfp_runtime_job_leases_owner_idx",
   "d": "public.sfp_runtime_job_leases USING btree (deployment_identity, owner_epoch, lease_expires_at)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "idx",
  "key": "provider_operations.provider_operations_provider_request_uidx",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_provider_request_uidx",
   "d": "UNIQUE public.provider_operations USING btree (provider, provider_request_id) WHERE (provider_request_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "idx",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_operation_idx",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_operation_idx",
   "d": "public.sfp_provider_usage_reconciliations USING btree (operation_id)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_runtime_owner_authority.sfp_runtime_owner_authority_singleton_chk",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "sfp_runtime_owner_authority_singleton_chk",
   "d": "CHECK ((authority_key = ''routine_sfp''::text))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_runtime_owner_authority.sfp_runtime_owner_authority_epoch_chk",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "sfp_runtime_owner_authority_epoch_chk",
   "d": "CHECK ((owner_epoch > 0))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_runtime_owner_authority.sfp_runtime_owner_authority_pkey",
  "expected": {
   "t": "sfp_runtime_owner_authority",
   "n": "sfp_runtime_owner_authority_pkey",
   "d": "PRIMARY KEY (authority_key)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_runtime_job_leases.sfp_runtime_job_leases_epoch_chk",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "sfp_runtime_job_leases_epoch_chk",
   "d": "CHECK ((owner_epoch > 0))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_runtime_job_leases.sfp_runtime_job_leases_pkey",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "sfp_runtime_job_leases_pkey",
   "d": "PRIMARY KEY (operation_id)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_runtime_job_leases.sfp_runtime_job_leases_operation_id_fkey",
  "expected": {
   "t": "sfp_runtime_job_leases",
   "n": "sfp_runtime_job_leases_operation_id_fkey",
   "d": "FOREIGN KEY (operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "provider_operations.provider_operations_settled_units_nonnegative_chk",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_settled_units_nonnegative_chk",
   "d": "CHECK ((settled_units >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "provider_operations.provider_operations_usage_contract_chk",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_usage_contract_chk",
   "d": "CHECK (((provider_usage_status IS NULL) OR (provider_usage_status = ANY (ARRAY[''known''::text, ''unknown''::text, ''conflict''::text, ''not_applicable''::text]))))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_status_chk",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_status_chk",
   "d": "CHECK ((usage_status = ANY (ARRAY[''known''::text, ''unknown''::text, ''conflict''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_reconciliations_pkey",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_reconciliations_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_operation_request_uidx",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_operation_request_uidx",
   "d": "UNIQUE (provider, provider_request_id)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_reconciliations_provider_fkey",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_reconciliations_provider_fkey",
   "d": "FOREIGN KEY (provider) REFERENCES provider_controls(provider)",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_reconciliations_operation_id_fkey",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_reconciliations_operation_id_fkey",
   "d": "FOREIGN KEY (operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "provider_operations.provider_operations_known_usage_complete_chk",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_known_usage_complete_chk",
   "d": "CHECK (((provider_usage_status IS DISTINCT FROM ''known''::text) OR ((provider_usage_quantity IS NOT NULL) AND (provider_usage_quantity >= (0)::numeric) AND (provider_usage_unit IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0313_sfp_runtime_and_billing",
  "kind": "cons",
  "key": "sfp_provider_usage_reconciliations.sfp_provider_usage_known_contract_chk",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "sfp_provider_usage_known_contract_chk",
   "d": "CHECK (((usage_status <> ''known''::text) OR ((usage_quantity IS NOT NULL) AND (usage_quantity >= (0)::numeric) AND (usage_unit IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "tables",
  "key": "contact_business_sfp_link_evidence",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "tables",
  "key": "sfp_recipient_address_commitments",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "tables",
  "key": "sfp_recipient_commitment_aliases",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "tables",
  "key": "sfp_enrollment_bridge_holds",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.decision_key",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "decision_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.contact_id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.business_id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.eligibility_id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "eligibility_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.source_kind",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.free_candidate_id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "free_candidate_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.paid_candidate_evidence_id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "paid_candidate_evidence_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.normalized_value_hash",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "normalized_value_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.normalized_value_hash_version",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "normalized_value_hash_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.contact_email_token_hash",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.validation_operation_id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "validation_operation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.facts_hash",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "facts_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.facts",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "facts",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.id",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_sfp_link_evidence.created_at",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "contact_business_link_decisions.sfp_evidence_id",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "sfp_evidence_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.program_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "program_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.recipient_identity_hash",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "recipient_identity_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.recipient_identity_hash_version",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "recipient_identity_hash_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.business_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.package_version_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "package_version_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.staging_intent_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "staging_intent_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.contact_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.contact_business_link_decision_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "contact_business_link_decision_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.committed_at",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "committed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.objective_key",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "objective_key",
   "typ": "text",
   "nn": true,
   "def": "8a76a83a14bd78e3c4a098b9947b27ac"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.state",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "cfb8e2fe9f11087de83e3d7f7aaf8107"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.created_at",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_campaign_staging_intents.recipient_commitment_id",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "recipient_commitment_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.commitment_id",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "commitment_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.staging_intent_id",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "staging_intent_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.source_kind",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.source_reference_id",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "source_reference_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.normalized_value_hash",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "normalized_value_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.normalized_value_hash_version",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "normalized_value_hash_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.disposition",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "disposition",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.reason_code",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "reason_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.id",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_commitment_aliases.created_at",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_ready_held_enrollments.contact_business_link_decision_id",
  "expected": {
   "t": "sfp_ready_held_enrollments",
   "n": "contact_business_link_decision_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_ready_held_enrollments.contact_business_link_revision",
  "expected": {
   "t": "sfp_ready_held_enrollments",
   "n": "contact_business_link_revision",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_ready_held_enrollments.recipient_commitment_id",
  "expected": {
   "t": "sfp_ready_held_enrollments",
   "n": "recipient_commitment_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_enrollment_bridge_holds.staging_intent_id",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "staging_intent_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_enrollment_bridge_holds.eligibility_id",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "eligibility_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_enrollment_bridge_holds.hold_code",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "hold_code",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_enrollment_bridge_holds.safe_detail",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "safe_detail",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_enrollment_bridge_holds.id",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_enrollment_bridge_holds.created_at",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.global_slot_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "global_slot_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_subject_idx",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_subject_idx",
   "d": "public.contact_business_sfp_link_evidence USING btree (contact_id, business_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_eligibility_idx",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_eligibility_idx",
   "d": "public.contact_business_sfp_link_evidence USING btree (eligibility_id)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "contact_business_link_decisions.contact_business_link_decisions_sfp_evidence_idx",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "contact_business_link_decisions_sfp_evidence_idx",
   "d": "public.contact_business_link_decisions USING btree (sfp_evidence_id) WHERE (sfp_evidence_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_program_hash_uidx",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_program_hash_uidx",
   "d": "UNIQUE public.sfp_recipient_address_commitments USING btree (program_id, objective_key, recipient_identity_hash)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_business_idx",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_business_idx",
   "d": "public.sfp_recipient_address_commitments USING btree (program_id, business_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_commitment_idx",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_commitment_idx",
   "d": "public.sfp_recipient_commitment_aliases USING btree (commitment_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "sfp_ready_held_enrollments.sfp_ready_held_enrollments_commitment_uidx",
  "expected": {
   "t": "sfp_ready_held_enrollments",
   "n": "sfp_ready_held_enrollments_commitment_uidx",
   "d": "UNIQUE public.sfp_ready_held_enrollments USING btree (recipient_commitment_id) WHERE (recipient_commitment_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "sfp_ready_held_enrollments.sfp_ready_held_enrollments_link_pin_idx",
  "expected": {
   "t": "sfp_ready_held_enrollments",
   "n": "sfp_ready_held_enrollments_link_pin_idx",
   "d": "public.sfp_ready_held_enrollments USING btree (contact_business_link_decision_id, contact_business_link_revision)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "idx",
  "key": "sfp_enrollment_bridge_holds.sfp_enrollment_bridge_holds_intent_latest_idx",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "sfp_enrollment_bridge_holds_intent_latest_idx",
   "d": "public.sfp_enrollment_bridge_holds USING btree (staging_intent_id, created_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_state_chk",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''claimed''::text, ''committed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_source_chk",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_source_chk",
   "d": "CHECK ((((source_kind = ''free''::text) AND (free_candidate_id IS NOT NULL) AND (paid_candidate_evidence_id IS NULL)) OR ((source_kind = ''paid''::text) AND (paid_candidate_evidence_id IS NOT NULL) AND (free_candidate_id IS NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_hash_version_chk",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_hash_version_chk",
   "d": "CHECK ((normalized_value_hash_version = ANY (ARRAY[0, 1])))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_pkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_decision_key_key",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_decision_key_key",
   "d": "UNIQUE (decision_key)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_contact_id_fkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_business_id_fkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_eligibility_id_fkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_eligibility_id_fkey",
   "d": "FOREIGN KEY (eligibility_id) REFERENCES sfp_outreach_eligibility(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_free_candidate_id_fkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_free_candidate_id_fkey",
   "d": "FOREIGN KEY (free_candidate_id) REFERENCES free_discovery_candidates(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evide_paid_candidate_evidence_id_fkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evide_paid_candidate_evidence_id_fkey",
   "d": "FOREIGN KEY (paid_candidate_evidence_id) REFERENCES sfp_paid_candidate_evidence(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_validation_operation_id_fkey",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_validation_operation_id_fkey",
   "d": "FOREIGN KEY (validation_operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_identity_chk",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_identity_chk",
   "d": "CHECK (((length(recipient_identity_hash) = 64) AND (recipient_identity_hash ~ ''^[0-9a-f]{64}$''::text) AND (recipient_identity_hash_version = 1)))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_objective_chk",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_objective_chk",
   "d": "CHECK ((length(TRIM(BOTH FROM objective_key)) > 0))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_commit_state_chk",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_commit_state_chk",
   "d": "CHECK ((((state = ''claimed''::text) AND (committed_at IS NULL)) OR ((state = ''committed''::text) AND (contact_id IS NOT NULL) AND (contact_business_link_decision_id IS NOT NULL) AND (committed_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_pkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_staging_intent_uidx",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_staging_intent_uidx",
   "d": "UNIQUE (staging_intent_id)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_program_id_fkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_program_id_fkey",
   "d": "FOREIGN KEY (program_id) REFERENCES sfp_programs(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_business_id_fkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_package_version_id_fkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_package_version_id_fkey",
   "d": "FOREIGN KEY (package_version_id) REFERENCES sfp_campaign_package_versions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_staging_intent_id_fkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_staging_intent_id_fkey",
   "d": "FOREIGN KEY (staging_intent_id) REFERENCES sfp_campaign_staging_intents(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitments_contact_id_fkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitments_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_address_commitm_contact_business_link_decisi_fkey",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_address_commitm_contact_business_link_decisi_fkey",
   "d": "FOREIGN KEY (contact_business_link_decision_id) REFERENCES contact_business_link_decisions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_source_chk",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_source_chk",
   "d": "CHECK ((source_kind = ANY (ARRAY[''free''::text, ''paid''::text, ''contact''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_hash_version_chk",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_hash_version_chk",
   "d": "CHECK ((normalized_value_hash_version = ANY (ARRAY[0, 1])))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_disposition_chk",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_disposition_chk",
   "d": "CHECK ((disposition = ANY (ARRAY[''initial''::text, ''reused''::text, ''held''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_pkey",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_attempt_uidx",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_attempt_uidx",
   "d": "UNIQUE (staging_intent_id, commitment_id, disposition)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_commitment_id_fkey",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_commitment_id_fkey",
   "d": "FOREIGN KEY (commitment_id) REFERENCES sfp_recipient_address_commitments(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_staging_intent_id_fkey",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_staging_intent_id_fkey",
   "d": "FOREIGN KEY (staging_intent_id) REFERENCES sfp_campaign_staging_intents(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_enrollment_bridge_holds.sfp_enrollment_bridge_holds_pkey",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "sfp_enrollment_bridge_holds_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_enrollment_bridge_holds.sfp_enrollment_bridge_holds_staging_intent_id_fkey",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "sfp_enrollment_bridge_holds_staging_intent_id_fkey",
   "d": "FOREIGN KEY (staging_intent_id) REFERENCES sfp_campaign_staging_intents(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_enrollment_bridge_holds.sfp_enrollment_bridge_holds_eligibility_id_fkey",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "sfp_enrollment_bridge_holds_eligibility_id_fkey",
   "d": "FOREIGN KEY (eligibility_id) REFERENCES sfp_outreach_eligibility(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_global_slot_subject_fk",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_global_slot_subject_fk",
   "d": "FOREIGN KEY (global_slot_id, business_id, recipient_identity_hash) REFERENCES sfp_global_recipient_slots(id, business_id, recipient_identity_hash) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "func",
  "key": "enforce_reviewed_contact_business_link().enforce_reviewed_contact_business_link",
  "expected": {
   "n": "enforce_reviewed_contact_business_link",
   "t": "enforce_reviewed_contact_business_link()",
   "d": "048173e2d19b863ceeedcf574570125d"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "func",
  "key": "cro02_sfp_link_evidence_append_only().cro02_sfp_link_evidence_append_only",
  "expected": {
   "n": "cro02_sfp_link_evidence_append_only",
   "t": "cro02_sfp_link_evidence_append_only()",
   "d": "fd3a86f890a2920912d1495290829299"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "func",
  "key": "sfp_recipient_commitment_aliases_append_only().sfp_recipient_commitment_aliases_append_only",
  "expected": {
   "n": "sfp_recipient_commitment_aliases_append_only",
   "t": "sfp_recipient_commitment_aliases_append_only()",
   "d": "a11354e2a000c4027dbf3dc462821407"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "func",
  "key": "sfp_recipient_commitment_transition().sfp_recipient_commitment_transition",
  "expected": {
   "n": "sfp_recipient_commitment_transition",
   "t": "sfp_recipient_commitment_transition()",
   "d": "540b74a9a5c7c0c415a39d519d7b3536"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "func",
  "key": "sfp_enrollment_bridge_holds_append_only().sfp_enrollment_bridge_holds_append_only",
  "expected": {
   "n": "sfp_enrollment_bridge_holds_append_only",
   "t": "sfp_enrollment_bridge_holds_append_only()",
   "d": "7d49bc0ba2b5edee02ea4488afe59387"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "trig",
  "key": "contact_business_sfp_link_evidence.contact_business_sfp_link_evidence_append_only",
  "expected": {
   "t": "contact_business_sfp_link_evidence",
   "n": "contact_business_sfp_link_evidence_append_only",
   "d": "CREATE TRIGGER contact_business_sfp_link_evidence_append_only BEFORE DELETE OR UPDATE ON public.contact_business_sfp_link_evidence FOR EACH ROW EXECUTE FUNCTION cro02_sfp_link_evidence_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "trig",
  "key": "sfp_recipient_commitment_aliases.sfp_recipient_commitment_aliases_append_only",
  "expected": {
   "t": "sfp_recipient_commitment_aliases",
   "n": "sfp_recipient_commitment_aliases_append_only",
   "d": "CREATE TRIGGER sfp_recipient_commitment_aliases_append_only BEFORE DELETE OR UPDATE ON public.sfp_recipient_commitment_aliases FOR EACH ROW EXECUTE FUNCTION sfp_recipient_commitment_aliases_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "trig",
  "key": "sfp_recipient_address_commitments.sfp_recipient_commitment_transition",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_commitment_transition",
   "d": "CREATE TRIGGER sfp_recipient_commitment_transition BEFORE DELETE OR UPDATE ON public.sfp_recipient_address_commitments FOR EACH ROW EXECUTE FUNCTION sfp_recipient_commitment_transition()",
   "ok": "O"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "trig",
  "key": "sfp_enrollment_bridge_holds.sfp_enrollment_bridge_holds_append_only",
  "expected": {
   "t": "sfp_enrollment_bridge_holds",
   "n": "sfp_enrollment_bridge_holds_append_only",
   "d": "CREATE TRIGGER sfp_enrollment_bridge_holds_append_only BEFORE DELETE OR UPDATE ON public.sfp_enrollment_bridge_holds FOR EACH ROW EXECUTE FUNCTION sfp_enrollment_bridge_holds_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0314_sfp_verified_recipient_link_commitments",
  "kind": "trig",
  "key": "contact_business_link_decisions.contact_business_link_review_contract",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "contact_business_link_review_contract",
   "d": "CREATE TRIGGER contact_business_link_review_contract BEFORE INSERT OR UPDATE ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION enforce_reviewed_contact_business_link()",
   "ok": "O"
  }
 },
 {
  "tag": "0316_sfp_source_retrieval_indexes",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_contact_identity_name_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_contact_identity_name_key_idx",
   "d": "public.sunbiz_entities USING btree (contact_identity_name_key) WHERE (filing_number IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0316_sfp_source_retrieval_indexes",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_contact_identity_dba_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_contact_identity_dba_key_idx",
   "d": "public.sunbiz_entities USING btree (contact_identity_dba_key) WHERE ((filing_number IS NOT NULL) AND (dba IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "tables",
  "key": "sfp_provider_retrieval_tasks",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.provider",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "provider",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.task_kind",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "task_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.provider_task_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "provider_task_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.provider_reference",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "provider_reference",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.submission_operation_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "submission_operation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.completion_operation_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "completion_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.contact_operation_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "contact_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.stage_run_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "stage_run_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.business_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.business_name_snapshot",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "business_name_snapshot",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.domain_snapshot",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "domain_snapshot",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.city_snapshot",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "city_snapshot",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.state_snapshot",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "state_snapshot",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.request_fingerprint",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "request_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.provider_completed_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "provider_completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.completion_time_lower_bound_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "completion_time_lower_bound_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.completion_time_bound_kind",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "completion_time_bound_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.results_expires_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "results_expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.expires_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.lease_token",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "lease_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.lease_expires_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.last_error_code",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "last_error_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.completed_result_count",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "completed_result_count",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.completed_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.cohort_run_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "cohort_run_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.state",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "98122fabd3ae17f459486dc6c1f19cbb"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.submitted_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "submitted_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.next_poll_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "next_poll_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.attempt_count",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.completed_result_hashes",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "completed_result_hashes",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.created_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.updated_at",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "idx",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_claim_idx",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_claim_idx",
   "d": "public.sfp_provider_retrieval_tasks USING btree (state, next_poll_at, lease_expires_at, submitted_at) WHERE (state = ANY (ARRAY[''submitted''::text, ''polling''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "idx",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_business_idx",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_business_idx",
   "d": "public.sfp_provider_retrieval_tasks USING btree (business_id, submitted_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "idx",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_stage_idx",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_stage_idx",
   "d": "public.sfp_provider_retrieval_tasks USING btree (stage_run_id, business_id, state)",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_provider_check",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_provider_check",
   "d": "CHECK ((provider = ''outscraper''::text))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_task_kind_check",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_task_kind_check",
   "d": "CHECK ((task_kind = ANY (ARRAY[''maps_search''::text, ''leads_and_contacts''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_state_check",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''submitted''::text, ''polling''::text, ''completed''::text, ''no_result''::text, ''failed''::text, ''expired''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_request_fingerprint_check",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_request_fingerprint_check",
   "d": "CHECK ((request_fingerprint ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_completion_time_bound_kind_check",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_completion_time_bound_kind_check",
   "d": "CHECK ((completion_time_bound_kind = ANY (ARRAY[''provider_completed_at''::text, ''last_pending_observed''::text, ''submission_started''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_attempt_count_check",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_attempt_count_check",
   "d": "CHECK ((attempt_count >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_task_expiry_chk",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_task_expiry_chk",
   "d": "CHECK ((expires_at > submitted_at))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_task_results_expiry_chk",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_task_results_expiry_chk",
   "d": "CHECK ((((provider_completed_at IS NOT NULL) AND (completion_time_bound_kind = ''provider_completed_at''::text) AND (completion_time_lower_bound_at = provider_completed_at) AND (results_expires_at = (provider_completed_at + ''04:00:00''::interval))) OR ((provider_completed_at IS NULL) AND (completion_time_bound_kind = ANY (ARRAY[''last_pending_observed''::text, ''submission_started''::text])) AND (results_expires_at = (completion_time_lower_bound_at + ''04:00:00''::interval)))))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_task_result_count_chk",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_task_result_count_chk",
   "d": "CHECK (((completed_result_count IS NULL) OR (completed_result_count >= 0)))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_task_lease_chk",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_task_lease_chk",
   "d": "CHECK ((((state = ''polling''::text) AND (lease_token IS NOT NULL) AND (lease_expires_at IS NOT NULL)) OR ((state <> ''polling''::text) AND (lease_token IS NULL) AND (lease_expires_at IS NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_task_hashes_array_chk",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_task_hashes_array_chk",
   "d": "CHECK ((jsonb_typeof(completed_result_hashes) = ''array''::text))",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_pkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_task_provider_id_uidx",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_task_provider_id_uidx",
   "d": "UNIQUE (provider, provider_task_id)",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_submission_operation_id_fkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_submission_operation_id_fkey",
   "d": "FOREIGN KEY (submission_operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_completion_operation_id_fkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_completion_operation_id_fkey",
   "d": "FOREIGN KEY (completion_operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_contact_operation_id_fkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_contact_operation_id_fkey",
   "d": "FOREIGN KEY (contact_operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_stage_run_id_fkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_stage_run_id_fkey",
   "d": "FOREIGN KEY (stage_run_id) REFERENCES sfp_stage_runs(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_cohort_run_id_fkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_cohort_run_id_fkey",
   "d": "FOREIGN KEY (cohort_run_id) REFERENCES sfp_cohort_runs(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0317_sfp_provider_retrieval_tasks",
  "kind": "cons",
  "key": "sfp_provider_retrieval_tasks.sfp_provider_retrieval_tasks_business_id_fkey",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "sfp_provider_retrieval_tasks_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "tables",
  "key": "sfp_ready_held_consumer_items",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.staging_intent_id",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "staging_intent_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.actor_id",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.claim_token",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.lease_expires_at",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_owner_epoch",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_owner_epoch",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_owner_token",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_owner_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_deployment_identity",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_deployment_identity",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_environment_identity",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_environment_identity",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_artifact_sha",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_artifact_sha",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_process_identity",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_process_identity",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.runtime_queue_topology_hash",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "runtime_queue_topology_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.outcome_code",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "outcome_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.completed_at",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.id",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.state",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.attempt_count",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.next_attempt_at",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "next_attempt_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.result",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.created_at",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "columns",
  "key": "sfp_ready_held_consumer_items.updated_at",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "idx",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_claim_idx",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_claim_idx",
   "d": "public.sfp_ready_held_consumer_items USING btree (state, next_attempt_at, lease_expires_at, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_items_state_check",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_items_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''claimed''::text, ''retry''::text, ''held''::text, ''completed''::text, ''dead_letter''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_items_attempt_count_check",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_items_attempt_count_check",
   "d": "CHECK ((attempt_count >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_owner_binding_chk",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_owner_binding_chk",
   "d": "CHECK ((((runtime_owner_epoch IS NULL) AND (runtime_owner_token IS NULL) AND (runtime_deployment_identity IS NULL) AND (runtime_environment_identity IS NULL) AND (runtime_artifact_sha IS NULL) AND (runtime_process_identity IS NULL) AND (runtime_queue_topology_hash IS NULL)) OR ((runtime_owner_epoch > 0) AND (runtime_owner_token IS NOT NULL) AND (runtime_deployment_identity IS NOT NULL) AND (runtime_environment_identity IS NOT NULL) AND (runtime_artifact_sha IS NOT NULL) AND (runtime_process_identity IS NOT NULL) AND (runtime_queue_topology_hash IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_claim_binding_chk",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_claim_binding_chk",
   "d": "CHECK ((((state = ''claimed''::text) AND (claim_token IS NOT NULL) AND (lease_expires_at IS NOT NULL) AND (runtime_owner_epoch IS NOT NULL) AND (runtime_owner_token IS NOT NULL)) OR (state <> ''claimed''::text)))",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_items_pkey",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_items_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_items_staging_intent_id_key",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_items_staging_intent_id_key",
   "d": "UNIQUE (staging_intent_id)",
   "ok": true
  }
 },
 {
  "tag": "0318_sfp_ready_held_consumer",
  "kind": "cons",
  "key": "sfp_ready_held_consumer_items.sfp_ready_held_consumer_items_staging_intent_id_fkey",
  "expected": {
   "t": "sfp_ready_held_consumer_items",
   "n": "sfp_ready_held_consumer_items_staging_intent_id_fkey",
   "d": "FOREIGN KEY (staging_intent_id) REFERENCES sfp_campaign_staging_intents(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0320_sfp_contact_address_serialization",
  "kind": "func",
  "key": "cro03_sfp_contact_address_commit_serialization().cro03_sfp_contact_address_commit_serialization",
  "expected": {
   "n": "cro03_sfp_contact_address_commit_serialization",
   "t": "cro03_sfp_contact_address_commit_serialization()",
   "d": "f501159c93a61706aaabaea257c8cf2a"
  }
 },
 {
  "tag": "0320_sfp_contact_address_serialization",
  "kind": "trig",
  "key": "contacts.cro03_sfp_contact_address_commit_serialization_trg",
  "expected": {
   "t": "contacts",
   "n": "cro03_sfp_contact_address_commit_serialization_trg",
   "d": "CREATE TRIGGER cro03_sfp_contact_address_commit_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION cro03_sfp_contact_address_commit_serialization()",
   "ok": "O"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "tables",
  "key": "sfp_runtime_release_selection_events",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "tables",
  "key": "sfp_runtime_release_selectors",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.deployment_identity",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "deployment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.environment_identity",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "environment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.artifact_sha",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "artifact_sha",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.queue_topology_hash",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "queue_topology_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.publisher_verified_artifact_sha",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "publisher_verified_artifact_sha",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.publisher_verified_deployment_identity",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "publisher_verified_deployment_identity",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.verification_reference",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "verification_reference",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.selected_by",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "selected_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.selection_event_id",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "selection_event_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.authority_key",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "authority_key",
   "typ": "text",
   "nn": true,
   "def": "08a1659796ad514d1cc013f915616c20"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.selected_at",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "selected_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.updated_at",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selectors.selection_version",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "selection_version",
   "typ": "bigint",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.action",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "action",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.actor_id",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.previous_selection",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "previous_selection",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.selected_release",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "selected_release",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.publisher_verification_reference",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "publisher_verification_reference",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.id",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "columns",
  "key": "sfp_runtime_release_selection_events.created_at",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "idx",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_events_created_idx",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_events_created_idx",
   "d": "public.sfp_runtime_release_selection_events USING btree (created_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_singleton_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_singleton_chk",
   "d": "CHECK ((authority_key = ''routine_sfp''::text))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_sha_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_sha_chk",
   "d": "CHECK (((artifact_sha ~ ''^[0-9a-fA-F]{40}$''::text) AND (publisher_verified_artifact_sha = artifact_sha)))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_deployment_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_deployment_chk",
   "d": "CHECK (((deployment_identity <> ''''::text) AND (publisher_verified_deployment_identity = deployment_identity)))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_environment_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_environment_chk",
   "d": "CHECK ((environment_identity <> ''''::text))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_topology_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_topology_chk",
   "d": "CHECK ((queue_topology_hash ~ ''^[0-9a-fA-F]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_verification_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_verification_chk",
   "d": "CHECK (((length(btrim(verification_reference)) >= 1) AND (length(btrim(verification_reference)) <= 500)))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_actor_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_actor_chk",
   "d": "CHECK ((length(btrim(selected_by)) > 0))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_version_chk",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_version_chk",
   "d": "CHECK ((selection_version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selectors_pkey",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selectors_pkey",
   "d": "PRIMARY KEY (authority_key)",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_events_action_check",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_events_action_check",
   "d": "CHECK ((action = ANY (ARRAY[''bootstrap''::text, ''transfer''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_event_actor_chk",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_event_actor_chk",
   "d": "CHECK ((length(btrim(actor_id)) > 0))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_event_verification_chk",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_event_verification_chk",
   "d": "CHECK (((length(btrim(publisher_verification_reference)) >= 1) AND (length(btrim(publisher_verification_reference)) <= 500)))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_event_release_object_chk",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_event_release_object_chk",
   "d": "CHECK ((jsonb_typeof(selected_release) = ''object''::text))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_event_previous_object_chk",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_event_previous_object_chk",
   "d": "CHECK (((previous_selection IS NULL) OR (jsonb_typeof(previous_selection) = ''object''::text)))",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_events_pkey",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_events_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "cons",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selectors_selection_event_id_sfp_runtime_re",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selectors_selection_event_id_sfp_runtime_re",
   "d": "FOREIGN KEY (selection_event_id) REFERENCES sfp_runtime_release_selection_events(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "func",
  "key": "guard_sfp_runtime_release_selector_mutation().guard_sfp_runtime_release_selector_mutation",
  "expected": {
   "n": "guard_sfp_runtime_release_selector_mutation",
   "t": "guard_sfp_runtime_release_selector_mutation()",
   "d": "18c59463bb08387a17896f585cf7fc85"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "func",
  "key": "reject_sfp_runtime_release_selection_event_mutation().reject_sfp_runtime_release_selection_event_mutation",
  "expected": {
   "n": "reject_sfp_runtime_release_selection_event_mutation",
   "t": "reject_sfp_runtime_release_selection_event_mutation()",
   "d": "932affdd41f772db7108a771640d533c"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "trig",
  "key": "sfp_runtime_release_selectors.sfp_runtime_release_selector_mutation_guard",
  "expected": {
   "t": "sfp_runtime_release_selectors",
   "n": "sfp_runtime_release_selector_mutation_guard",
   "d": "CREATE TRIGGER sfp_runtime_release_selector_mutation_guard BEFORE INSERT OR DELETE OR UPDATE ON public.sfp_runtime_release_selectors FOR EACH ROW EXECUTE FUNCTION guard_sfp_runtime_release_selector_mutation()",
   "ok": "O"
  }
 },
 {
  "tag": "0319_sfp_runtime_release_selector",
  "kind": "trig",
  "key": "sfp_runtime_release_selection_events.sfp_runtime_release_selection_events_immutable",
  "expected": {
   "t": "sfp_runtime_release_selection_events",
   "n": "sfp_runtime_release_selection_events_immutable",
   "d": "CREATE TRIGGER sfp_runtime_release_selection_events_immutable BEFORE DELETE OR UPDATE ON public.sfp_runtime_release_selection_events FOR EACH ROW EXECUTE FUNCTION reject_sfp_runtime_release_selection_event_mutation()",
   "ok": "O"
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "columns",
  "key": "provider_operations.provider_usage_quantity",
  "expected": {
   "t": "provider_operations",
   "n": "provider_usage_quantity",
   "typ": "numeric",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "columns",
  "key": "sfp_provider_usage_reconciliations.usage_quantity",
  "expected": {
   "t": "sfp_provider_usage_reconciliations",
   "n": "usage_quantity",
   "typ": "numeric",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "columns",
  "key": "provider_operations.sfp_dispatch_receipt",
  "expected": {
   "t": "provider_operations",
   "n": "sfp_dispatch_receipt",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "columns",
  "key": "provider_operations.sfp_dispatch_receipt_fingerprint",
  "expected": {
   "t": "provider_operations",
   "n": "sfp_dispatch_receipt_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "cons",
  "key": "provider_operations.provider_operations_dispatch_receipt_contract_chk",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_dispatch_receipt_contract_chk",
   "d": "CHECK ((((sfp_dispatch_receipt IS NULL) AND (sfp_dispatch_receipt_fingerprint IS NULL)) OR ((sfp_dispatch_receipt IS NOT NULL) AND (sfp_dispatch_receipt_fingerprint IS NOT NULL) AND (jsonb_typeof(sfp_dispatch_receipt) = ''object''::text) AND (sfp_dispatch_receipt_fingerprint ~ ''^[0-9a-f]{64}$''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "func",
  "key": "guard_sfp_dispatch_receipt_immutable().guard_sfp_dispatch_receipt_immutable",
  "expected": {
   "n": "guard_sfp_dispatch_receipt_immutable",
   "t": "guard_sfp_dispatch_receipt_immutable()",
   "d": "df81bbe80dde30113d715bd89e900934"
  }
 },
 {
  "tag": "0321_sfp_exact_dispatch_receipts",
  "kind": "trig",
  "key": "provider_operations.provider_operations_dispatch_receipt_immutable_trg",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_dispatch_receipt_immutable_trg",
   "d": "CREATE TRIGGER provider_operations_dispatch_receipt_immutable_trg BEFORE UPDATE ON public.provider_operations FOR EACH ROW EXECUTE FUNCTION guard_sfp_dispatch_receipt_immutable()",
   "ok": "O"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "func",
  "key": "cro03_sfp_business_safety_fact_serialization().cro03_sfp_business_safety_fact_serialization",
  "expected": {
   "n": "cro03_sfp_business_safety_fact_serialization",
   "t": "cro03_sfp_business_safety_fact_serialization()",
   "d": "27b34b9cba2808fdef97df74a0bfe01d"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "func",
  "key": "cro03_sfp_contact_address_commit_serialization().cro03_sfp_contact_address_commit_serialization",
  "expected": {
   "n": "cro03_sfp_contact_address_commit_serialization",
   "t": "cro03_sfp_contact_address_commit_serialization()",
   "d": "f501159c93a61706aaabaea257c8cf2a"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "func",
  "key": "cro03_sfp_eligibility_projection_serialization().cro03_sfp_eligibility_projection_serialization",
  "expected": {
   "n": "cro03_sfp_eligibility_projection_serialization",
   "t": "cro03_sfp_eligibility_projection_serialization()",
   "d": "86571440618b277642cfc00d88393a61"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "trig",
  "key": "sdr_merchants.sfp_sdr_merchants_business_safety_serialization_trg",
  "expected": {
   "t": "sdr_merchants",
   "n": "sfp_sdr_merchants_business_safety_serialization_trg",
   "d": "CREATE TRIGGER sfp_sdr_merchants_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sdr_merchants FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()",
   "ok": "O"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "trig",
  "key": "canonical_source_links.sfp_canonical_source_links_business_safety_serialization_trg",
  "expected": {
   "t": "canonical_source_links",
   "n": "sfp_canonical_source_links_business_safety_serialization_trg",
   "d": "CREATE TRIGGER sfp_canonical_source_links_business_safety_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.canonical_source_links FOR EACH ROW EXECUTE FUNCTION cro03_sfp_business_safety_fact_serialization()",
   "ok": "O"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "trig",
  "key": "contacts.cro03_sfp_contact_address_commit_serialization_trg",
  "expected": {
   "t": "contacts",
   "n": "cro03_sfp_contact_address_commit_serialization_trg",
   "d": "CREATE TRIGGER cro03_sfp_contact_address_commit_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION cro03_sfp_contact_address_commit_serialization()",
   "ok": "O"
  }
 },
 {
  "tag": "0322_sfp_common_eligibility_lock_protocol",
  "kind": "trig",
  "key": "sfp_outreach_eligibility.sfp_eligibility_projection_serialization_trg",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_eligibility_projection_serialization_trg",
   "d": "CREATE TRIGGER sfp_eligibility_projection_serialization_trg BEFORE INSERT OR DELETE OR UPDATE ON public.sfp_outreach_eligibility FOR EACH STATEMENT EXECUTE FUNCTION cro03_sfp_eligibility_projection_serialization()",
   "ok": "O"
  }
 },
 {
  "tag": "0323_sunbiz_publish_safe_identity_keys",
  "kind": "columns",
  "key": "sunbiz_entities.contact_identity_name_key",
  "expected": {
   "t": "sunbiz_entities",
   "n": "contact_identity_name_key",
   "typ": "text",
   "nn": false,
   "def": "6610b808564c2b183432bda623458f2d"
  }
 },
 {
  "tag": "0323_sunbiz_publish_safe_identity_keys",
  "kind": "columns",
  "key": "sunbiz_entities.contact_identity_dba_key",
  "expected": {
   "t": "sunbiz_entities",
   "n": "contact_identity_dba_key",
   "typ": "text",
   "nn": false,
   "def": "34bb7754eec42a596f8f8f1e649ddb94"
  }
 },
 {
  "tag": "0323_sunbiz_publish_safe_identity_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_contact_identity_name_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_contact_identity_name_key_idx",
   "d": "public.sunbiz_entities USING btree (contact_identity_name_key) WHERE (filing_number IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0323_sunbiz_publish_safe_identity_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_contact_identity_dba_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_contact_identity_dba_key_idx",
   "d": "public.sunbiz_entities USING btree (contact_identity_dba_key) WHERE ((filing_number IS NOT NULL) AND (dba IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0324_sfp_recipient_scoped_eligibility",
  "kind": "idx",
  "key": "sfp_outreach_eligibility.sfp_outreach_run_business_unresolved_policy_uidx",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_run_business_unresolved_policy_uidx",
   "d": "UNIQUE public.sfp_outreach_eligibility USING btree (cohort_run_id, business_id, policy_version) WHERE (normalized_value_hash IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0324_sfp_recipient_scoped_eligibility",
  "kind": "idx",
  "key": "sfp_outreach_eligibility.sfp_outreach_run_business_recipient_policy_uidx",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_run_business_recipient_policy_uidx",
   "d": "UNIQUE public.sfp_outreach_eligibility USING btree (cohort_run_id, business_id, policy_version, normalized_value_hash)",
   "ok": true
  }
 },
 {
  "tag": "0325_crm_evidence_relationship_authority",
  "kind": "columns",
  "key": "contact_business_system_link_evidence.source_entity_id",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "source_entity_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0325_crm_evidence_relationship_authority",
  "kind": "func",
  "key": "crm_identity_name(text).crm_identity_name",
  "expected": {
   "n": "crm_identity_name",
   "t": "crm_identity_name(text)",
   "d": "e08540c2598977eb9b6683d1a64b1a44"
  }
 },
 {
  "tag": "0325_crm_evidence_relationship_authority",
  "kind": "func",
  "key": "crm_identity_domain(text).crm_identity_domain",
  "expected": {
   "n": "crm_identity_domain",
   "t": "crm_identity_domain(text)",
   "d": "a123547e5cd0e4819a4ef813b17254fe"
  }
 },
 {
  "tag": "0325_crm_evidence_relationship_authority",
  "kind": "func",
  "key": "crm_automatic_relationship_reasons(integer,integer,uuid,integer).crm_automatic_relationship_reasons",
  "expected": {
   "n": "crm_automatic_relationship_reasons",
   "t": "crm_automatic_relationship_reasons(integer,integer,uuid,integer)",
   "d": "19af4a33c1ef9829c447a8bae5c65ea7"
  }
 },
 {
  "tag": "0325_crm_evidence_relationship_authority",
  "kind": "func",
  "key": "enforce_reviewed_contact_business_link().enforce_reviewed_contact_business_link",
  "expected": {
   "n": "enforce_reviewed_contact_business_link",
   "t": "enforce_reviewed_contact_business_link()",
   "d": "048173e2d19b863ceeedcf574570125d"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "tables",
  "key": "sfp_global_recipient_slots",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "columns",
  "key": "sfp_global_recipient_slots.business_id",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "columns",
  "key": "sfp_global_recipient_slots.recipient_identity_hash",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "recipient_identity_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "columns",
  "key": "sfp_global_recipient_slots.slot",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "slot",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "columns",
  "key": "sfp_global_recipient_slots.id",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "columns",
  "key": "sfp_global_recipient_slots.created_at",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "columns",
  "key": "sfp_recipient_address_commitments.global_slot_id",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "global_slot_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_global_recipient_slots.sfp_global_recipient_slots_slot_check",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "sfp_global_recipient_slots_slot_check",
   "d": "CHECK (((slot >= 1) AND (slot <= 3)))",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_global_recipient_slots.sfp_global_recipient_slots_pkey",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "sfp_global_recipient_slots_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_global_recipient_slots.sfp_global_slot_business_number_unique",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "sfp_global_slot_business_number_unique",
   "d": "UNIQUE (business_id, slot)",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_global_recipient_slots.sfp_global_slot_address_unique",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "sfp_global_slot_address_unique",
   "d": "UNIQUE (recipient_identity_hash)",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_global_recipient_slots.sfp_global_slot_subject_unique",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "sfp_global_slot_subject_unique",
   "d": "UNIQUE (id, business_id, recipient_identity_hash)",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_global_recipient_slots.sfp_global_recipient_slots_business_id_fkey",
  "expected": {
   "t": "sfp_global_recipient_slots",
   "n": "sfp_global_recipient_slots_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "cons",
  "key": "sfp_recipient_address_commitments.sfp_recipient_global_slot_subject_fk",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_recipient_global_slot_subject_fk",
   "d": "FOREIGN KEY (global_slot_id, business_id, recipient_identity_hash) REFERENCES sfp_global_recipient_slots(id, business_id, recipient_identity_hash) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "func",
  "key": "crm_enforce_global_recipient_capacity().crm_enforce_global_recipient_capacity",
  "expected": {
   "n": "crm_enforce_global_recipient_capacity",
   "t": "crm_enforce_global_recipient_capacity()",
   "d": "53e1137f52959b63f4497ac8624b7b16"
  }
 },
 {
  "tag": "0326_sfp_global_recipient_slots",
  "kind": "trig",
  "key": "sfp_recipient_address_commitments.sfp_global_recipient_capacity_contract",
  "expected": {
   "t": "sfp_recipient_address_commitments",
   "n": "sfp_global_recipient_capacity_contract",
   "d": "CREATE TRIGGER sfp_global_recipient_capacity_contract BEFORE INSERT ON public.sfp_recipient_address_commitments FOR EACH ROW EXECUTE FUNCTION crm_enforce_global_recipient_capacity()",
   "ok": "O"
  }
 },
 {
  "tag": "0327_crm_effective_vertical_projection",
  "kind": "columns",
  "key": "businesses.effective_vertical_id",
  "expected": {
   "t": "businesses",
   "n": "effective_vertical_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0327_crm_effective_vertical_projection",
  "kind": "columns",
  "key": "businesses.effective_vertical_status",
  "expected": {
   "t": "businesses",
   "n": "effective_vertical_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0327_crm_effective_vertical_projection",
  "kind": "columns",
  "key": "contacts.effective_vertical_id",
  "expected": {
   "t": "contacts",
   "n": "effective_vertical_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0327_crm_effective_vertical_projection",
  "kind": "columns",
  "key": "contacts.effective_vertical_status",
  "expected": {
   "t": "contacts",
   "n": "effective_vertical_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0327_crm_effective_vertical_projection",
  "kind": "idx",
  "key": "contacts.contacts_effective_vertical_idx",
  "expected": {
   "t": "contacts",
   "n": "contacts_effective_vertical_idx",
   "d": "public.contacts USING btree (effective_vertical_id) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0327_crm_effective_vertical_projection",
  "kind": "idx",
  "key": "businesses.businesses_effective_vertical_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_effective_vertical_idx",
   "d": "public.businesses USING btree (effective_vertical_id)",
   "ok": true
  }
 },
 {
  "tag": "0328_sfp_recipient_association_pins",
  "kind": "columns",
  "key": "sfp_outreach_eligibility.recipient_association_pins",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "recipient_association_pins",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_source_link_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_source_link_id_fkey",
   "d": "FOREIGN KEY (source_link_id) REFERENCES canonical_source_links(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_source_entity_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_source_entity_id_fkey",
   "d": "FOREIGN KEY (source_entity_id) REFERENCES sunbiz_entities(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "contact_business_link_decisions.contact_business_link_decisions_system_evidence_id_fkey",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "contact_business_link_decisions_system_evidence_id_fkey",
   "d": "FOREIGN KEY (system_evidence_id) REFERENCES contact_business_system_link_evidence(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "sfp_outreach_eligibility.sfp_outreach_eligibility_source_ref_one_of_chk",
  "expected": {
   "t": "sfp_outreach_eligibility",
   "n": "sfp_outreach_eligibility_source_ref_one_of_chk",
   "d": "CHECK (((source_kind IS NULL) OR ((source_kind = ''free''::text) AND (candidate_id IS NOT NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''paid''::text) AND (paid_candidate_evidence_id IS NOT NULL) AND (candidate_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''contact''::text) AND (contact_id IS NOT NULL) AND (candidate_id IS NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_business_link_decision_id IS NOT NULL) AND (contact_business_link_revision IS NOT NULL) AND (normalized_value_hash IS NOT NULL) AND (normalized_value_hash_version IS NOT NULL) AND (normalized_value_hash_version = ANY (ARRAY[0, 1])))))",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "sfp_campaign_staging_intents.sfp_campaign_staging_intents_source_ref_one_of_chk",
  "expected": {
   "t": "sfp_campaign_staging_intents",
   "n": "sfp_campaign_staging_intents_source_ref_one_of_chk",
   "d": "CHECK ((((source_kind = ''free''::text) AND (candidate_id IS NOT NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''paid''::text) AND (paid_candidate_evidence_id IS NOT NULL) AND (candidate_id IS NULL) AND (contact_id IS NULL)) OR ((source_kind = ''contact''::text) AND (contact_id IS NOT NULL) AND (candidate_id IS NULL) AND (paid_candidate_evidence_id IS NULL) AND (contact_business_link_decision_id IS NOT NULL) AND (contact_business_link_revision IS NOT NULL) AND (normalized_value_hash IS NOT NULL) AND (normalized_value_hash_version IS NOT NULL) AND (normalized_value_hash_version = ANY (ARRAY[0, 1])))))",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_contact_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "cons",
  "key": "contact_business_system_link_evidence.contact_business_system_link_evidence_business_id_fkey",
  "expected": {
   "t": "contact_business_system_link_evidence",
   "n": "contact_business_system_link_evidence_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "func",
  "key": "crm_identity_name(text).crm_identity_name",
  "expected": {
   "n": "crm_identity_name",
   "t": "crm_identity_name(text)",
   "d": "e08540c2598977eb9b6683d1a64b1a44"
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "func",
  "key": "crm_identity_domain(text).crm_identity_domain",
  "expected": {
   "n": "crm_identity_domain",
   "t": "crm_identity_domain(text)",
   "d": "a123547e5cd0e4819a4ef813b17254fe"
  }
 },
 {
  "tag": "0329_crm_native_contract_repair",
  "kind": "func",
  "key": "crm_automatic_relationship_reasons(integer,integer,uuid,integer).crm_automatic_relationship_reasons",
  "expected": {
   "n": "crm_automatic_relationship_reasons",
   "t": "crm_automatic_relationship_reasons(integer,integer,uuid,integer)",
   "d": "19af4a33c1ef9829c447a8bae5c65ea7"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "tables",
  "key": "canonical_address_validation_claims",
  "expected": {
   "t": "canonical_address_validation_claims",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.email_token_hash",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.claim_token",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.lease_expires_at",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.operation_id",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.dispatched_at",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "dispatched_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.normalization_version",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "normalization_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "columns",
  "key": "canonical_address_validation_claims.updated_at",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "idx",
  "key": "provider_observations.canonical_address_receipt_lookup_idx",
  "expected": {
   "t": "provider_observations",
   "n": "canonical_address_receipt_lookup_idx",
   "d": "public.provider_observations USING btree (email_token_hash, observed_at DESC) WHERE ((provider = ''zerobounce''::text) AND (retryable = false) AND (outcome = ANY (ARRAY[''valid''::text, ''invalid''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "cons",
  "key": "canonical_address_validation_claims.canonical_address_validation_claims_lease_check",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "canonical_address_validation_claims_lease_check",
   "d": "CHECK (((claim_token IS NULL) = (lease_expires_at IS NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "cons",
  "key": "canonical_address_validation_claims.canonical_address_validation_claims_dispatch_check",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "canonical_address_validation_claims_dispatch_check",
   "d": "CHECK (((dispatched_at IS NULL) OR (operation_id IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "cons",
  "key": "canonical_address_validation_claims.canonical_address_validation_claims_pkey",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "canonical_address_validation_claims_pkey",
   "d": "PRIMARY KEY (email_token_hash)",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "cons",
  "key": "canonical_address_validation_claims.canonical_address_validation_claims_hash_check",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "canonical_address_validation_claims_hash_check",
   "d": "CHECK ((email_token_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "cons",
  "key": "canonical_address_validation_claims.canonical_address_validation_claims_version_check",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "canonical_address_validation_claims_version_check",
   "d": "CHECK ((normalization_version = 1))",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "cons",
  "key": "canonical_address_validation_claims.canonical_address_validation_claims_operation_id_fkey",
  "expected": {
   "t": "canonical_address_validation_claims",
   "n": "canonical_address_validation_claims_operation_id_fkey",
   "d": "FOREIGN KEY (operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0330_canonical_address_validation",
  "kind": "func",
  "key": "enforce_reviewed_contact_business_link().enforce_reviewed_contact_business_link",
  "expected": {
   "n": "enforce_reviewed_contact_business_link",
   "t": "enforce_reviewed_contact_business_link()",
   "d": "048173e2d19b863ceeedcf574570125d"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "columns",
  "key": "cr04_enrollment_intents.program_id",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "program_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "columns",
  "key": "cr04_enrollment_intents.business_id",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "business_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "columns",
  "key": "cr04_enrollment_intents.normalized_email_hash",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "normalized_email_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "columns",
  "key": "cr04_enrollment_intents.preparation_state",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "preparation_state",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "columns",
  "key": "cr04_enrollment_intents.preparation_snapshot",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "preparation_snapshot",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "idx",
  "key": "cr04_enrollment_intents.canonical_preparation_business_program_idx",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "canonical_preparation_business_program_idx",
   "d": "public.cr04_enrollment_intents USING btree (business_id, program_id, preparation_state)",
   "ok": true
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "idx",
  "key": "cr04_enrollment_intents.canonical_preparation_sequence_address_idx",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "canonical_preparation_sequence_address_idx",
   "d": "UNIQUE public.cr04_enrollment_intents USING btree (business_id, program_id, normalized_email_hash, sequence_id) WHERE (program_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "cons",
  "key": "cr04_enrollment_intents.canonical_preparation_scope_chk",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "canonical_preparation_scope_chk",
   "d": "CHECK ((((program_id IS NULL) AND (business_id IS NULL) AND (normalized_email_hash IS NULL) AND (preparation_state IS NULL) AND (preparation_snapshot IS NULL)) OR ((program_id IS NOT NULL) AND (business_id IS NOT NULL) AND (normalized_email_hash IS NOT NULL) AND (preparation_state IS NOT NULL) AND (preparation_snapshot IS NOT NULL) AND (normalized_email_hash ~ ''^[a-f0-9]{64}$''::text) AND (preparation_state = ANY (ARRAY[''pending_validation''::text, ''ready_held''::text, ''exception''::text, ''rejected''::text, ''suppressed''::text])) AND (jsonb_typeof(preparation_snapshot) = ''object''::text) AND (channel = ''email''::text) AND (status = ''blocked''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "func",
  "key": "crm_enforce_canonical_preparation_capacity().crm_enforce_canonical_preparation_capacity",
  "expected": {
   "n": "crm_enforce_canonical_preparation_capacity",
   "t": "crm_enforce_canonical_preparation_capacity()",
   "d": "331623eda059ce2ce668c62fbea3a5fa"
  }
 },
 {
  "tag": "0331_canonical_recipient_preparation",
  "kind": "trig",
  "key": "cr04_enrollment_intents.canonical_preparation_capacity",
  "expected": {
   "t": "cr04_enrollment_intents",
   "n": "canonical_preparation_capacity",
   "d": "CREATE TRIGGER canonical_preparation_capacity BEFORE INSERT OR UPDATE ON public.cr04_enrollment_intents FOR EACH ROW EXECUTE FUNCTION crm_enforce_canonical_preparation_capacity()",
   "ok": "O"
  }
 },
 {
  "tag": "0332_sfp_program_discovery_scope",
  "kind": "columns",
  "key": "sfp_stage_runs.cohort_run_id",
  "expected": {
   "t": "sfp_stage_runs",
   "n": "cohort_run_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0332_sfp_program_discovery_scope",
  "kind": "columns",
  "key": "sfp_provider_retrieval_tasks.cohort_run_id",
  "expected": {
   "t": "sfp_provider_retrieval_tasks",
   "n": "cohort_run_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0332_sfp_program_discovery_scope",
  "kind": "columns",
  "key": "sfp_stage_runs.program_id",
  "expected": {
   "t": "sfp_stage_runs",
   "n": "program_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0332_sfp_program_discovery_scope",
  "kind": "columns",
  "key": "sfp_stage_runs.selection_snapshot",
  "expected": {
   "t": "sfp_stage_runs",
   "n": "selection_snapshot",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0332_sfp_program_discovery_scope",
  "kind": "idx",
  "key": "sfp_stage_runs.sfp_stage_runs_program_stage_idx",
  "expected": {
   "t": "sfp_stage_runs",
   "n": "sfp_stage_runs_program_stage_idx",
   "d": "public.sfp_stage_runs USING btree (program_id, stage, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0332_sfp_program_discovery_scope",
  "kind": "cons",
  "key": "sfp_stage_runs.sfp_stage_runs_parent_scope_chk",
  "expected": {
   "t": "sfp_stage_runs",
   "n": "sfp_stage_runs_parent_scope_chk",
   "d": "CHECK ((((cohort_run_id IS NOT NULL) AND (program_id IS NULL) AND (selection_snapshot IS NULL)) OR ((cohort_run_id IS NULL) AND (program_id IS NOT NULL) AND (selection_snapshot IS NOT NULL) AND (jsonb_typeof(selection_snapshot) = ''object''::text) AND (selection_snapshot ? ''programHash''::text) AND (selection_snapshot ? ''businessPins''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0333_canonical_relationship_lookup_indexes",
  "kind": "idx",
  "key": "businesses.canonical_link_business_name_lookup_idx",
  "expected": {
   "t": "businesses",
   "n": "canonical_link_business_name_lookup_idx",
   "d": "public.businesses USING btree (crm_identity_name(canonical_name)) WHERE (record_class = ''canonical''::text)",
   "ok": true
  }
 },
 {
  "tag": "0333_canonical_relationship_lookup_indexes",
  "kind": "idx",
  "key": "sunbiz_entities.canonical_link_registry_name_lookup_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "canonical_link_registry_name_lookup_idx",
   "d": "public.sunbiz_entities USING btree (crm_identity_name(entity_name)) WHERE ((filing_number IS NOT NULL) AND (source = ANY (ARRAY[''sunbiz''::text, ''cordata''::text, ''corevt''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0333_canonical_relationship_lookup_indexes",
  "kind": "idx",
  "key": "sunbiz_entities.canonical_link_registry_dba_lookup_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "canonical_link_registry_dba_lookup_idx",
   "d": "public.sunbiz_entities USING btree (crm_identity_name(dba)) WHERE ((filing_number IS NOT NULL) AND (dba IS NOT NULL) AND (source = ANY (ARRAY[''sunbiz''::text, ''cordata''::text, ''corevt''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "tables",
  "key": "rep_message_drafts",
  "expected": {
   "t": "rep_message_drafts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "tables",
  "key": "rep_message_draft_commands",
  "expected": {
   "t": "rep_message_draft_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.actor_id",
  "expected": {
   "t": "rep_message_drafts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.context_type",
  "expected": {
   "t": "rep_message_drafts",
   "n": "context_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.context_id",
  "expected": {
   "t": "rep_message_drafts",
   "n": "context_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.channel",
  "expected": {
   "t": "rep_message_drafts",
   "n": "channel",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.id",
  "expected": {
   "t": "rep_message_drafts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.subject",
  "expected": {
   "t": "rep_message_drafts",
   "n": "subject",
   "typ": "text",
   "nn": true,
   "def": "86e751880b3791dd7c2efae188915799"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.body",
  "expected": {
   "t": "rep_message_drafts",
   "n": "body",
   "typ": "text",
   "nn": true,
   "def": "86e751880b3791dd7c2efae188915799"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.version",
  "expected": {
   "t": "rep_message_drafts",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_drafts.saved_at",
  "expected": {
   "t": "rep_message_drafts",
   "n": "saved_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_draft_commands.actor_id",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_draft_commands.command_id",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_draft_commands.payload_hash",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_draft_commands.result",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "columns",
  "key": "rep_message_draft_commands.created_at",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_drafts.rep_message_drafts_context_type_check",
  "expected": {
   "t": "rep_message_drafts",
   "n": "rep_message_drafts_context_type_check",
   "d": "CHECK ((context_type = ANY (ARRAY[''global''::text, ''contact''::text, ''prospect''::text, ''inbox''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_drafts.rep_message_drafts_channel_check",
  "expected": {
   "t": "rep_message_drafts",
   "n": "rep_message_drafts_channel_check",
   "d": "CHECK ((channel = ANY (ARRAY[''email''::text, ''sms''::text, ''ghl_chat''::text, ''voicemail''::text, ''site''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_drafts.rep_message_drafts_version_check",
  "expected": {
   "t": "rep_message_drafts",
   "n": "rep_message_drafts_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_drafts.rep_message_drafts_pkey",
  "expected": {
   "t": "rep_message_drafts",
   "n": "rep_message_drafts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_drafts.rep_message_drafts_context_key",
  "expected": {
   "t": "rep_message_drafts",
   "n": "rep_message_drafts_context_key",
   "d": "UNIQUE (actor_id, context_type, context_id, channel)",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_drafts.rep_message_drafts_actor_id_fkey",
  "expected": {
   "t": "rep_message_drafts",
   "n": "rep_message_drafts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_draft_commands.rep_message_draft_commands_pkey",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "rep_message_draft_commands_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0334_rep_message_drafts",
  "kind": "cons",
  "key": "rep_message_draft_commands.rep_message_draft_commands_actor_id_fkey",
  "expected": {
   "t": "rep_message_draft_commands",
   "n": "rep_message_draft_commands_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0335_workflow_recovery_fence",
  "kind": "columns",
  "key": "workflows.version",
  "expected": {
   "t": "workflows",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0335_workflow_recovery_fence",
  "kind": "columns",
  "key": "workflows.retired_at",
  "expected": {
   "t": "workflows",
   "n": "retired_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0335_workflow_recovery_fence",
  "kind": "cons",
  "key": "workflows.workflows_version_positive",
  "expected": {
   "t": "workflows",
   "n": "workflows_version_positive",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0336_recoverable_user_accounts",
  "kind": "columns",
  "key": "users.account_state",
  "expected": {
   "t": "users",
   "n": "account_state",
   "typ": "character varying(16)",
   "nn": true,
   "def": "7fd631269778e603b46f8f5da0e61608"
  }
 },
 {
  "tag": "0336_recoverable_user_accounts",
  "kind": "columns",
  "key": "users.account_version",
  "expected": {
   "t": "users",
   "n": "account_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0336_recoverable_user_accounts",
  "kind": "columns",
  "key": "users.auth_epoch",
  "expected": {
   "t": "users",
   "n": "auth_epoch",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0336_recoverable_user_accounts",
  "kind": "columns",
  "key": "auth_actions.issued_auth_epoch",
  "expected": {
   "t": "auth_actions",
   "n": "issued_auth_epoch",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0336_recoverable_user_accounts",
  "kind": "cons",
  "key": "users.users_account_state_supported",
  "expected": {
   "t": "users",
   "n": "users_account_state_supported",
   "d": "CHECK (((account_state)::text = ANY ((ARRAY[''active''::character varying, ''deactivated''::character varying])::text[])))",
   "ok": true
  }
 },
 {
  "tag": "0336_recoverable_user_accounts",
  "kind": "cons",
  "key": "users.users_account_fence_positive",
  "expected": {
   "t": "users",
   "n": "users_account_fence_positive",
   "d": "CHECK (((account_version > 0) AND (auth_epoch >= 0)))",
   "ok": true
  }
 },
 {
  "tag": "0337_work_command_identity_indexes",
  "kind": "idx",
  "key": "ticket_authority_events.ticket_authority_events_command_idx",
  "expected": {
   "t": "ticket_authority_events",
   "n": "ticket_authority_events_command_idx",
   "d": "public.ticket_authority_events USING btree (command_key) WHERE (command_key IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0337_work_command_identity_indexes",
  "kind": "idx",
  "key": "task_authority_events.task_authority_events_command_idx",
  "expected": {
   "t": "task_authority_events",
   "n": "task_authority_events_command_idx",
   "d": "public.task_authority_events USING btree (command_key) WHERE (command_key IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0338_task_native_identity_lookup",
  "kind": "idx",
  "key": "tasks.tasks_native_contact_identity_idx",
  "expected": {
   "t": "tasks",
   "n": "tasks_native_contact_identity_idx",
   "d": "public.tasks USING btree (contact_id, ghl_task_id) WHERE (ghl_task_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "tables",
  "key": "inbox_action_receipts",
  "expected": {
   "t": "inbox_action_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_items.version",
  "expected": {
   "t": "inbox_items",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.item_id",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "item_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.actor_id",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.command_id",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.payload_hash",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.result",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.id",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "columns",
  "key": "inbox_action_receipts.created_at",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "idx",
  "key": "inbox_action_receipts.inbox_action_receipts_actor_command_uidx",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "inbox_action_receipts_actor_command_uidx",
   "d": "UNIQUE public.inbox_action_receipts USING btree (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "cons",
  "key": "inbox_action_receipts.inbox_action_receipts_pkey",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "inbox_action_receipts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "cons",
  "key": "inbox_action_receipts.inbox_action_receipts_item_id_fkey",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "inbox_action_receipts_item_id_fkey",
   "d": "FOREIGN KEY (item_id) REFERENCES inbox_items(id)",
   "ok": true
  }
 },
 {
  "tag": "0339_inbox_work_commands",
  "kind": "cons",
  "key": "inbox_action_receipts.inbox_action_receipts_actor_id_fkey",
  "expected": {
   "t": "inbox_action_receipts",
   "n": "inbox_action_receipts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "tables",
  "key": "notification_actor_states",
  "expected": {
   "t": "notification_actor_states",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "columns",
  "key": "notification_actor_states.actor_id",
  "expected": {
   "t": "notification_actor_states",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "columns",
  "key": "notification_actor_states.notification_id",
  "expected": {
   "t": "notification_actor_states",
   "n": "notification_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "columns",
  "key": "notification_actor_states.read_at",
  "expected": {
   "t": "notification_actor_states",
   "n": "read_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "columns",
  "key": "notification_actor_states.dismissed_at",
  "expected": {
   "t": "notification_actor_states",
   "n": "dismissed_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "cons",
  "key": "notification_actor_states.notification_actor_states_actor_id_fkey",
  "expected": {
   "t": "notification_actor_states",
   "n": "notification_actor_states_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "cons",
  "key": "notification_actor_states.notification_actor_states_notification_id_fkey",
  "expected": {
   "t": "notification_actor_states",
   "n": "notification_actor_states_notification_id_fkey",
   "d": "FOREIGN KEY (notification_id) REFERENCES notifications(id)",
   "ok": true
  }
 },
 {
  "tag": "0340_notification_actor_state",
  "kind": "cons",
  "key": "notification_actor_states.notification_actor_states_pkey",
  "expected": {
   "t": "notification_actor_states",
   "n": "notification_actor_states_pkey",
   "d": "PRIMARY KEY (actor_id, notification_id)",
   "ok": true
  }
 },
 {
  "tag": "0341_contact_privacy_lifecycle",
  "kind": "columns",
  "key": "data_delete_requests.version",
  "expected": {
   "t": "data_delete_requests",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0341_contact_privacy_lifecycle",
  "kind": "columns",
  "key": "data_delete_requests.subject_contact_id",
  "expected": {
   "t": "data_delete_requests",
   "n": "subject_contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0341_contact_privacy_lifecycle",
  "kind": "columns",
  "key": "data_delete_requests.review_evidence",
  "expected": {
   "t": "data_delete_requests",
   "n": "review_evidence",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0341_contact_privacy_lifecycle",
  "kind": "columns",
  "key": "data_delete_requests.retention_reason",
  "expected": {
   "t": "data_delete_requests",
   "n": "retention_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0341_contact_privacy_lifecycle",
  "kind": "columns",
  "key": "data_delete_requests.execution_state",
  "expected": {
   "t": "data_delete_requests",
   "n": "execution_state",
   "typ": "text",
   "nn": true,
   "def": "3b340c0100d082ae7b2071009da06fc9"
  }
 },
 {
  "tag": "0341_contact_privacy_lifecycle",
  "kind": "columns",
  "key": "contacts.lifecycle_version",
  "expected": {
   "t": "contacts",
   "n": "lifecycle_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "tables",
  "key": "contact_lifecycle_receipts",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "columns",
  "key": "contact_lifecycle_receipts.actor_id",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "columns",
  "key": "contact_lifecycle_receipts.command_id",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "columns",
  "key": "contact_lifecycle_receipts.payload_hash",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "columns",
  "key": "contact_lifecycle_receipts.result",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "columns",
  "key": "contact_lifecycle_receipts.created_at",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "cons",
  "key": "contact_lifecycle_receipts.contact_lifecycle_receipts_pkey",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "contact_lifecycle_receipts_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0342_contact_lifecycle_receipts",
  "kind": "cons",
  "key": "contact_lifecycle_receipts.contact_lifecycle_receipts_actor_id_fkey",
  "expected": {
   "t": "contact_lifecycle_receipts",
   "n": "contact_lifecycle_receipts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "tables",
  "key": "note_command_receipts",
  "expected": {
   "t": "note_command_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "notes.deleted_at",
  "expected": {
   "t": "notes",
   "n": "deleted_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "note_command_receipts.actor_id",
  "expected": {
   "t": "note_command_receipts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "note_command_receipts.command_id",
  "expected": {
   "t": "note_command_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "notes.version",
  "expected": {
   "t": "notes",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "note_command_receipts.note_id",
  "expected": {
   "t": "note_command_receipts",
   "n": "note_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "note_command_receipts.payload_hash",
  "expected": {
   "t": "note_command_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "note_command_receipts.result",
  "expected": {
   "t": "note_command_receipts",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "columns",
  "key": "note_command_receipts.created_at",
  "expected": {
   "t": "note_command_receipts",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "cons",
  "key": "note_command_receipts.note_command_receipts_pkey",
  "expected": {
   "t": "note_command_receipts",
   "n": "note_command_receipts_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "cons",
  "key": "note_command_receipts.note_command_receipts_actor_id_fkey",
  "expected": {
   "t": "note_command_receipts",
   "n": "note_command_receipts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0343_note_commands",
  "kind": "cons",
  "key": "note_command_receipts.note_command_receipts_note_id_fkey",
  "expected": {
   "t": "note_command_receipts",
   "n": "note_command_receipts_note_id_fkey",
   "d": "FOREIGN KEY (note_id) REFERENCES notes(id)",
   "ok": true
  }
 },
 {
  "tag": "0344_company_creator_authority",
  "kind": "columns",
  "key": "companies.created_by_user_id",
  "expected": {
   "t": "companies",
   "n": "created_by_user_id",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "tables",
  "key": "sequence_command_receipts",
  "expected": {
   "t": "sequence_command_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "follow_up_sequences.version",
  "expected": {
   "t": "follow_up_sequences",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "follow_up_sequences.retired_at",
  "expected": {
   "t": "follow_up_sequences",
   "n": "retired_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "sequence_command_receipts.actor_id",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "sequence_command_receipts.command_id",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "sequence_command_receipts.sequence_id",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "sequence_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "sequence_command_receipts.payload_hash",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "sequence_command_receipts.result",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "columns",
  "key": "sequence_command_receipts.created_at",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "cons",
  "key": "sequence_command_receipts.sequence_command_receipts_pkey",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "sequence_command_receipts_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "cons",
  "key": "sequence_command_receipts.sequence_command_receipts_actor_id_fkey",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "sequence_command_receipts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0345_sequence_retirement",
  "kind": "cons",
  "key": "sequence_command_receipts.sequence_command_receipts_sequence_id_fkey",
  "expected": {
   "t": "sequence_command_receipts",
   "n": "sequence_command_receipts_sequence_id_fkey",
   "d": "FOREIGN KEY (sequence_id) REFERENCES follow_up_sequences(id)",
   "ok": true
  }
 },
 {
  "tag": "0346_rep_invite_purpose",
  "kind": "cons",
  "key": "auth_actions.auth_actions_purpose_check",
  "expected": {
   "t": "auth_actions",
   "n": "auth_actions_purpose_check",
   "d": "CHECK (((purpose)::text = ANY ((ARRAY[''user_password_reset''::character varying, ''user_email_verification''::character varying, ''merchant_activation''::character varying, ''partner_password_reset''::character varying, ''partner_invite''::character varying, ''partner_org_activation''::character varying, ''partner_org_password_reset''::character varying, ''agent_rep_invite''::character varying])::text[])))",
   "ok": true
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "tables",
  "key": "rfi_command_receipts",
  "expected": {
   "t": "rfi_command_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.actor_id",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfis.authority_fence",
  "expected": {
   "t": "rfis",
   "n": "authority_fence",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.command_id",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.rfi_id",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "rfi_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.operation",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "operation",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.payload_hash",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.result",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "columns",
  "key": "rfi_command_receipts.created_at",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "cons",
  "key": "rfi_command_receipts.rfi_command_receipts_operation_check",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "rfi_command_receipts_operation_check",
   "d": "CHECK ((operation = ANY (ARRAY[''create''::text, ''edit''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "cons",
  "key": "rfi_command_receipts.rfi_command_receipts_pkey",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "rfi_command_receipts_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "cons",
  "key": "rfi_command_receipts.rfi_command_receipts_actor_id_fkey",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "rfi_command_receipts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0347_rfi_work_commands",
  "kind": "cons",
  "key": "rfi_command_receipts.rfi_command_receipts_rfi_id_fkey",
  "expected": {
   "t": "rfi_command_receipts",
   "n": "rfi_command_receipts_rfi_id_fkey",
   "d": "FOREIGN KEY (rfi_id) REFERENCES rfis(id)",
   "ok": true
  }
 },
 {
  "tag": "0348_import_identity_bridge_contract",
  "kind": "trig",
  "key": "cro03_source_observations.cro03_source_observation_immutable",
  "expected": {
   "t": "cro03_source_observations",
   "n": "cro03_source_observation_immutable",
   "d": "CREATE TRIGGER cro03_source_observation_immutable BEFORE DELETE OR UPDATE ON public.cro03_source_observations FOR EACH ROW EXECUTE FUNCTION cro03_immutable_row_guard()",
   "ok": "O"
  }
 },
 {
  "tag": "0349_source_family_relationship_identity",
  "kind": "func",
  "key": "crm_automatic_relationship_reasons(integer,integer,uuid,integer).crm_automatic_relationship_reasons",
  "expected": {
   "n": "crm_automatic_relationship_reasons",
   "t": "crm_automatic_relationship_reasons(integer,integer,uuid,integer)",
   "d": "19af4a33c1ef9829c447a8bae5c65ea7"
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_name_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_name_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[1]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_normalized_name_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_normalized_name_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[2]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_domain_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_domain_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[3]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_count_domain_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_count_domain_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[4])) WHERE (record_class = ''canonical''::text)",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_phone_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_phone_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[5]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_address_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_address_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[6]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "businesses.businesses_coverage_street_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_street_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[7]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_domain_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_domain_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[1]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_phone_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_phone_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[2]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_owner_phone_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_owner_phone_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[3]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_address_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_address_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[4]))",
   "ok": true
  }
 },
 {
  "tag": "0350_contact_coverage_indexed_keys",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_street_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_street_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[5]))",
   "ok": true
  }
 },
 {
  "tag": "0351_contact_email_absence_nullable",
  "kind": "columns",
  "key": "contacts.email",
  "expected": {
   "t": "contacts",
   "n": "email",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0352_contact_mailbox_identity",
  "kind": "idx",
  "key": "contacts.contacts_active_email_idx",
  "expected": {
   "t": "contacts",
   "n": "contacts_active_email_idx",
   "d": "public.contacts USING btree (email) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0353_contact_readiness_timestamp_parity",
  "kind": "columns",
  "key": "contacts.readiness_updated_at",
  "expected": {
   "t": "contacts",
   "n": "readiness_updated_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0353_contact_readiness_timestamp_parity",
  "kind": "columns",
  "key": "contacts.last_meaningful_contact_mutation_at",
  "expected": {
   "t": "contacts",
   "n": "last_meaningful_contact_mutation_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "columns",
  "key": "businesses.coverage_keys",
  "expected": {
   "t": "businesses",
   "n": "coverage_keys",
   "typ": "text[]",
   "nn": false,
   "def": "0396b74c42fe070aa4738a4f946cb6df"
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "columns",
  "key": "sunbiz_entities.coverage_keys",
  "expected": {
   "t": "sunbiz_entities",
   "n": "coverage_keys",
   "typ": "text[]",
   "nn": false,
   "def": "e9501bdff693f2bdd686d7be4a223df6"
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_name_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_name_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[1]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_normalized_name_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_normalized_name_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[2]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_domain_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_domain_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[3]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_count_domain_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_count_domain_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[4])) WHERE (record_class = ''canonical''::text)",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_phone_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_phone_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[5]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_address_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_address_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[6]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "businesses.businesses_coverage_street_key_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_coverage_street_key_idx",
   "d": "public.businesses USING btree ((coverage_keys[7]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_domain_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_domain_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[1]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_phone_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_phone_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[2]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_owner_phone_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_owner_phone_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[3]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_address_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_address_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[4]))",
   "ok": true
  }
 },
 {
  "tag": "0354_contact_coverage_single_rewrite",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_coverage_street_key_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_coverage_street_key_idx",
   "d": "public.sunbiz_entities USING btree ((coverage_keys[5]))",
   "ok": true
  }
 },
 {
  "tag": "0355_business_shared_domain_identity",
  "kind": "idx",
  "key": "businesses.businesses_website_domain_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_website_domain_idx",
   "d": "public.businesses USING btree (website_domain)",
   "ok": true
  }
 },
 {
  "tag": "0356_contact_linker_indexed_domain",
  "kind": "idx",
  "key": "businesses.canonical_link_business_domain_lookup_idx",
  "expected": {
   "t": "businesses",
   "n": "canonical_link_business_domain_lookup_idx",
   "d": "public.businesses USING btree (crm_identity_domain(website_domain)) WHERE (record_class = ''canonical''::text)",
   "ok": true
  }
 },
 {
  "tag": "0357_contact_incremental_change_probes",
  "kind": "idx",
  "key": "businesses.contact_change_business_name_idx",
  "expected": {
   "t": "businesses",
   "n": "contact_change_business_name_idx",
   "d": "public.businesses USING btree (crm_identity_name(canonical_name))",
   "ok": true
  }
 },
 {
  "tag": "0357_contact_incremental_change_probes",
  "kind": "idx",
  "key": "businesses.contact_change_business_domain_idx",
  "expected": {
   "t": "businesses",
   "n": "contact_change_business_domain_idx",
   "d": "public.businesses USING btree (crm_identity_domain(website_domain))",
   "ok": true
  }
 },
 {
  "tag": "0357_contact_incremental_change_probes",
  "kind": "idx",
  "key": "sunbiz_entities.contact_change_registry_name_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "contact_change_registry_name_idx",
   "d": "public.sunbiz_entities USING btree (crm_identity_name(entity_name), updated_at)",
   "ok": true
  }
 },
 {
  "tag": "0357_contact_incremental_change_probes",
  "kind": "idx",
  "key": "sunbiz_entities.contact_change_registry_dba_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "contact_change_registry_dba_idx",
   "d": "public.sunbiz_entities USING btree (crm_identity_name(dba), updated_at)",
   "ok": true
  }
 },
 {
  "tag": "0357_contact_incremental_change_probes",
  "kind": "idx",
  "key": "canonical_source_links.contact_change_source_key_idx",
  "expected": {
   "t": "canonical_source_links",
   "n": "contact_change_source_key_idx",
   "d": "public.canonical_source_links USING btree (stable_key)",
   "ok": true
  }
 },
 {
  "tag": "0358_retained_sunbiz_contact_chain",
  "kind": "idx",
  "key": "prospects.prospects_retained_contact_idx",
  "expected": {
   "t": "prospects",
   "n": "prospects_retained_contact_idx",
   "d": "public.prospects USING btree (contact_id) WHERE (contact_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0358_retained_sunbiz_contact_chain",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_retained_prospect_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_retained_prospect_idx",
   "d": "public.sunbiz_entities USING btree (prospect_id) WHERE (prospect_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "tables",
  "key": "email_domain_checks",
  "expected": {
   "t": "email_domain_checks",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "tables",
  "key": "contact_email_prefilter",
  "expected": {
   "t": "contact_email_prefilter",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "email_domain_checks.domain",
  "expected": {
   "t": "email_domain_checks",
   "n": "domain",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "email_domain_checks.status",
  "expected": {
   "t": "email_domain_checks",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "email_domain_checks.detail",
  "expected": {
   "t": "email_domain_checks",
   "n": "detail",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "email_domain_checks.mx_host_count",
  "expected": {
   "t": "email_domain_checks",
   "n": "mx_host_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "email_domain_checks.checked_at",
  "expected": {
   "t": "email_domain_checks",
   "n": "checked_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "contact_email_prefilter.contact_id",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "contact_email_prefilter.email_token_hash",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "contact_email_prefilter.domain",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "contact_email_prefilter.status",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "columns",
  "key": "contact_email_prefilter.checked_at",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "checked_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "idx",
  "key": "contact_email_prefilter.contact_email_prefilter_status_idx",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "contact_email_prefilter_status_idx",
   "d": "public.contact_email_prefilter USING btree (status)",
   "ok": true
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "cons",
  "key": "email_domain_checks.email_domain_checks_pkey",
  "expected": {
   "t": "email_domain_checks",
   "n": "email_domain_checks_pkey",
   "d": "PRIMARY KEY (domain)",
   "ok": true
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "cons",
  "key": "contact_email_prefilter.contact_email_prefilter_pkey",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "contact_email_prefilter_pkey",
   "d": "PRIMARY KEY (contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0359_email_prefilter",
  "kind": "cons",
  "key": "contact_email_prefilter.contact_email_prefilter_contact_id_fkey",
  "expected": {
   "t": "contact_email_prefilter",
   "n": "contact_email_prefilter_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "tables",
  "key": "contact_business_first_party_link_evidence",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "tables",
  "key": "free_discovery_materialization_outcomes",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.decision_key",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "decision_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.contact_id",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.business_id",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.candidate_id",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "candidate_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.candidate_hash",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "candidate_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.contact_email_token_hash",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.address_domain",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "address_domain",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.domain_basis",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "domain_basis",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.attribution_scope",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "attribution_scope",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.candidate_source",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "candidate_source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.rule_version",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "rule_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.facts_hash",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "facts_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.facts",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "facts",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.id",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.created_at",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_link_decisions.first_party_evidence_id",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "first_party_evidence_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.candidate_id",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "candidate_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.outcome",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "outcome",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.reason_code",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "reason_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.contact_id",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.business_id",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "business_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.rule_version",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "rule_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "free_discovery_materialization_outcomes.evaluated_at",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "evaluated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.crawl_domain",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "crawl_domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.business_site_domain",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "business_site_domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.site_relation",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "site_relation",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "idx",
  "key": "contact_business_link_decisions.contact_business_link_decisions_first_party_evidence_idx",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "contact_business_link_decisions_first_party_evidence_idx",
   "d": "public.contact_business_link_decisions USING btree (first_party_evidence_id) WHERE (first_party_evidence_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "idx",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_subject_idx",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_subject_idx",
   "d": "public.contact_business_first_party_link_evidence USING btree (contact_id, business_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "idx",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_candidate_idx",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_candidate_idx",
   "d": "public.contact_business_first_party_link_evidence USING btree (candidate_id)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "idx",
  "key": "free_discovery_materialization_outcomes.free_discovery_materialization_outcomes_held_idx",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "free_discovery_materialization_outcomes_held_idx",
   "d": "public.free_discovery_materialization_outcomes USING btree (evaluated_at) WHERE (outcome = ''held''::text)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_basis_chk",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_basis_chk",
   "d": "CHECK ((domain_basis = ANY (ARRAY[''business_domain''::text, ''provider_mailbox''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_scope_chk",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_scope_chk",
   "d": "CHECK ((attribution_scope = ANY (ARRAY[''role''::text, ''named''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_hash_chk",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_hash_chk",
   "d": "CHECK ((contact_email_token_hash ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_pkey",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_decision_key_key",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_decision_key_key",
   "d": "UNIQUE (decision_key)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_contact_id_fkey",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_business_id_fkey",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_candidate_id_fkey",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_candidate_id_fkey",
   "d": "FOREIGN KEY (candidate_id) REFERENCES free_discovery_candidates(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "free_discovery_materialization_outcomes.free_discovery_materialization_outcomes_outcome_chk",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "free_discovery_materialization_outcomes_outcome_chk",
   "d": "CHECK ((outcome = ANY (ARRAY[''linked''::text, ''already_linked''::text, ''held''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "free_discovery_materialization_outcomes.free_discovery_materialization_outcomes_pkey",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "free_discovery_materialization_outcomes_pkey",
   "d": "PRIMARY KEY (candidate_id)",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "free_discovery_materialization_outcomes.free_discovery_materialization_outcomes_candidate_id_fkey",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "free_discovery_materialization_outcomes_candidate_id_fkey",
   "d": "FOREIGN KEY (candidate_id) REFERENCES free_discovery_candidates(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "free_discovery_materialization_outcomes.free_discovery_materialization_outcomes_contact_id_fkey",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "free_discovery_materialization_outcomes_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "cons",
  "key": "free_discovery_materialization_outcomes.free_discovery_materialization_outcomes_business_id_fkey",
  "expected": {
   "t": "free_discovery_materialization_outcomes",
   "n": "free_discovery_materialization_outcomes_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "func",
  "key": "enforce_reviewed_contact_business_link().enforce_reviewed_contact_business_link",
  "expected": {
   "n": "enforce_reviewed_contact_business_link",
   "t": "enforce_reviewed_contact_business_link()",
   "d": "048173e2d19b863ceeedcf574570125d"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "func",
  "key": "cro02_first_party_link_evidence_append_only().cro02_first_party_link_evidence_append_only",
  "expected": {
   "n": "cro02_first_party_link_evidence_append_only",
   "t": "cro02_first_party_link_evidence_append_only()",
   "d": "e4608707669e39a77e0423f3f3f2bbc0"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "trig",
  "key": "contact_business_first_party_link_evidence.contact_business_first_party_link_evidence_append_only",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "contact_business_first_party_link_evidence_append_only",
   "d": "CREATE TRIGGER contact_business_first_party_link_evidence_append_only BEFORE DELETE OR UPDATE ON public.contact_business_first_party_link_evidence FOR EACH ROW EXECUTE FUNCTION cro02_first_party_link_evidence_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0361_first_party_staged_email_links",
  "kind": "trig",
  "key": "contact_business_link_decisions.contact_business_link_review_contract",
  "expected": {
   "t": "contact_business_link_decisions",
   "n": "contact_business_link_review_contract",
   "d": "CREATE TRIGGER contact_business_link_review_contract BEFORE INSERT OR UPDATE ON public.contact_business_link_decisions FOR EACH ROW EXECUTE FUNCTION enforce_reviewed_contact_business_link()",
   "ok": "O"
  }
 },
 {
  "tag": "0362_first_party_link_attribution",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.crawl_domain",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "crawl_domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0362_first_party_link_attribution",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.business_site_domain",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "business_site_domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0362_first_party_link_attribution",
  "kind": "columns",
  "key": "contact_business_first_party_link_evidence.site_relation",
  "expected": {
   "t": "contact_business_first_party_link_evidence",
   "n": "site_relation",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0362_first_party_link_attribution",
  "kind": "func",
  "key": "enforce_reviewed_contact_business_link().enforce_reviewed_contact_business_link",
  "expected": {
   "n": "enforce_reviewed_contact_business_link",
   "t": "enforce_reviewed_contact_business_link()",
   "d": "048173e2d19b863ceeedcf574570125d"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "tables",
  "key": "sfp_serper_lookup_memory",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.business_id",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.purpose",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "purpose",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.requested_evidence",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "requested_evidence",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.outcome_class",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "outcome_class",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.rule_version",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "rule_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.input_fingerprint",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "input_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.reason_summary",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "reason_summary",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.observed_at",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "observed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.expires_at",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.claim_token",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.claim_expires_at",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "claim_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.requests_used",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "requests_used",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.updated_at",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "serper_lookup_attempts.reported_credits",
  "expected": {
   "t": "serper_lookup_attempts",
   "n": "reported_credits",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "serper_lookup_attempts.rule_version",
  "expected": {
   "t": "serper_lookup_attempts",
   "n": "rule_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.claim_input_fingerprint",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "claim_input_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "idx",
  "key": "sfp_serper_lookup_memory.sfp_serper_lookup_memory_expiry_idx",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "sfp_serper_lookup_memory_expiry_idx",
   "d": "public.sfp_serper_lookup_memory USING btree (expires_at)",
   "ok": true
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "cons",
  "key": "sfp_serper_lookup_memory.sfp_serper_lookup_memory_outcome_chk",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "sfp_serper_lookup_memory_outcome_chk",
   "d": "CHECK (((outcome_class IS NULL) OR (outcome_class = ANY (ARRAY[''no_match''::text, ''rejected''::text, ''ambiguous''::text, ''accepted_no_website''::text, ''provider_failure''::text]))))",
   "ok": true
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "cons",
  "key": "sfp_serper_lookup_memory.sfp_serper_lookup_memory_recorded_chk",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "sfp_serper_lookup_memory_recorded_chk",
   "d": "CHECK (((outcome_class IS NULL) OR ((rule_version IS NOT NULL) AND (input_fingerprint IS NOT NULL) AND (observed_at IS NOT NULL) AND (expires_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "cons",
  "key": "sfp_serper_lookup_memory.sfp_serper_lookup_memory_pkey",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "sfp_serper_lookup_memory_pkey",
   "d": "PRIMARY KEY (business_id, purpose)",
   "ok": true
  }
 },
 {
  "tag": "0363_serper_lookup_memory",
  "kind": "cons",
  "key": "sfp_serper_lookup_memory.sfp_serper_lookup_memory_business_id_fkey",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "sfp_serper_lookup_memory_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "tables",
  "key": "contact_business_link_dispositions",
  "expected": {
   "t": "contact_business_link_dispositions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "tables",
  "key": "contact_link_acceptance_baselines",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "tables",
  "key": "contact_link_acceptance_members",
  "expected": {
   "t": "contact_link_acceptance_members",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.contact_id",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.outcome",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "outcome",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.reason_code",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "reason_code",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.rule_version",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "rule_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.evidence_fingerprint",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "evidence_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.next_retry_trigger",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "next_retry_trigger",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.next_retry_at",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "next_retry_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.business_id",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "business_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.run_id",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "run_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.evidence_refs",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "evidence_refs",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.evaluation_count",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "evaluation_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.first_evaluated_at",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "first_evaluated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_business_link_dispositions.evaluated_at",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "evaluated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_baselines.rule_version",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "n": "rule_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_baselines.contact_count",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "n": "contact_count",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_baselines.id",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_baselines.captured_at",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "n": "captured_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_baselines.population",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "n": "population",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_members.baseline_id",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "baseline_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_members.contact_id",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_members.record_class",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "record_class",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "columns",
  "key": "contact_link_acceptance_members.linked_at_capture",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "linked_at_capture",
   "typ": "boolean",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "idx",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_outcome_idx",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_outcome_idx",
   "d": "public.contact_business_link_dispositions USING btree (outcome, reason_code)",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "idx",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_retry_idx",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_retry_idx",
   "d": "public.contact_business_link_dispositions USING btree (next_retry_at) WHERE (outcome = ''retryable''::text)",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "idx",
  "key": "contact_link_acceptance_members.contact_link_acceptance_members_contact_idx",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "contact_link_acceptance_members_contact_idx",
   "d": "public.contact_link_acceptance_members USING btree (contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_link_acceptance_members.contact_link_acceptance_members_pkey",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "contact_link_acceptance_members_pkey",
   "d": "PRIMARY KEY (baseline_id, contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_link_acceptance_members.contact_link_acceptance_members_baseline_id_fkey",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "contact_link_acceptance_members_baseline_id_fkey",
   "d": "FOREIGN KEY (baseline_id) REFERENCES contact_link_acceptance_baselines(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_link_acceptance_members.contact_link_acceptance_members_contact_id_fkey",
  "expected": {
   "t": "contact_link_acceptance_members",
   "n": "contact_link_acceptance_members_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_outcome_chk",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_outcome_chk",
   "d": "CHECK ((outcome = ANY (ARRAY[''linked''::text, ''unsupported''::text, ''awaiting_review''::text, ''retryable''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_retry_chk",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_retry_chk",
   "d": "CHECK ((((outcome = ''linked''::text) AND (next_retry_trigger IS NULL)) OR ((outcome <> ''linked''::text) AND (next_retry_trigger IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_retryable_at_chk",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_retryable_at_chk",
   "d": "CHECK (((outcome <> ''retryable''::text) OR (next_retry_at IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_pkey",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_pkey",
   "d": "PRIMARY KEY (contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_contact_id_fkey",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_business_link_dispositions.contact_business_link_dispositions_business_id_fkey",
  "expected": {
   "t": "contact_business_link_dispositions",
   "n": "contact_business_link_dispositions_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE SET NULL",
   "ok": true
  }
 },
 {
  "tag": "0364_contact_link_dispositions",
  "kind": "cons",
  "key": "contact_link_acceptance_baselines.contact_link_acceptance_baselines_pkey",
  "expected": {
   "t": "contact_link_acceptance_baselines",
   "n": "contact_link_acceptance_baselines_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "tables",
  "key": "sfp_serper_credit_ledger",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_lookup_memory.claim_input_fingerprint",
  "expected": {
   "t": "sfp_serper_lookup_memory",
   "n": "claim_input_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.allowance_key",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "allowance_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.run_token",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "run_token",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.endpoint",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "endpoint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.reserved_credits",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "reserved_credits",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.settled_credits",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "settled_credits",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.settled_at",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "settled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.id",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.state",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "96b666e63f65c9aefc87f3cea8441f38"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "columns",
  "key": "sfp_serper_credit_ledger.created_at",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "idx",
  "key": "sfp_serper_credit_ledger.sfp_serper_credit_ledger_window_idx",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "sfp_serper_credit_ledger_window_idx",
   "d": "public.sfp_serper_credit_ledger USING btree (allowance_key, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "cons",
  "key": "sfp_serper_credit_ledger.sfp_serper_credit_ledger_state_chk",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "sfp_serper_credit_ledger_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''reserved''::text, ''settled''::text, ''settled_unknown''::text, ''not_sent''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "cons",
  "key": "sfp_serper_credit_ledger.sfp_serper_credit_ledger_reserved_chk",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "sfp_serper_credit_ledger_reserved_chk",
   "d": "CHECK ((reserved_credits > 0))",
   "ok": true
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "cons",
  "key": "sfp_serper_credit_ledger.sfp_serper_credit_ledger_settled_chk",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "sfp_serper_credit_ledger_settled_chk",
   "d": "CHECK (((settled_credits IS NULL) OR (settled_credits >= 0)))",
   "ok": true
  }
 },
 {
  "tag": "0365_serper_credit_ledger_and_claim_pin",
  "kind": "cons",
  "key": "sfp_serper_credit_ledger.sfp_serper_credit_ledger_pkey",
  "expected": {
   "t": "sfp_serper_credit_ledger",
   "n": "sfp_serper_credit_ledger_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0366_sfp_vertical_policy_acceptance",
  "kind": "columns",
  "key": "sfp_classification_evidence.acceptance_basis",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "acceptance_basis",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0366_sfp_vertical_policy_acceptance",
  "kind": "columns",
  "key": "sfp_classification_evidence.acceptance_policy_version",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "acceptance_policy_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0366_sfp_vertical_policy_acceptance",
  "kind": "columns",
  "key": "sfp_classification_evidence.acceptance_facts",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "acceptance_facts",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0366_sfp_vertical_policy_acceptance",
  "kind": "columns",
  "key": "sfp_classification_evidence.input_fingerprint",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "input_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0366_sfp_vertical_policy_acceptance",
  "kind": "columns",
  "key": "sfp_classification_evidence.website_content_hash",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "website_content_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0366_sfp_vertical_policy_acceptance",
  "kind": "cons",
  "key": "sfp_classification_evidence.sfp_classification_evidence_policy_acceptance_chk",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "sfp_classification_evidence_policy_acceptance_chk",
   "d": "CHECK ((((NOT (admission_tier IS DISTINCT FROM ''policy_accepted''::text)) = (acceptance_basis IS NOT NULL)) AND ((acceptance_basis IS NULL) OR (acceptance_basis = ANY (ARRAY[''website_services''::text, ''listing_category''::text, ''website_and_listing''::text, ''ai_cited''::text]))) AND ((admission_tier IS DISTINCT FROM ''policy_accepted''::text) OR ((outcome = ''target''::text) AND (resolved_vertical_id IS NOT NULL) AND (acceptance_policy_version IS NOT NULL) AND (acceptance_facts IS NOT NULL) AND (input_fingerprint IS NOT NULL)))))",
   "ok": true
  }
 },
 {
  "tag": "0367_sfp_admission_tier_policy_accepted_constraint",
  "kind": "cons",
  "key": "sfp_classification_evidence.sfp_classification_evidence_admission_tier_v2_chk",
  "expected": {
   "t": "sfp_classification_evidence",
   "n": "sfp_classification_evidence_admission_tier_v2_chk",
   "d": "CHECK (((admission_tier IS NULL) OR (admission_tier = ANY (ARRAY[''resolved_high''::text, ''resolved_medium''::text, ''policy_accepted''::text]))))",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "tables",
  "key": "zerobounce_ambiguous_recoveries",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.email_token_hash",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.superseded_operation_ids",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "superseded_operation_ids",
   "typ": "uuid[]",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.authorization_key",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "authorization_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.authorized_by",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "authorized_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.cooldown_until",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "cooldown_until",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.consumed_at",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "consumed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.consumed_claim_token",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "consumed_claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.new_operation_id",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "new_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.id",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.authorized_at",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "authorized_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.state",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "e1eefb363cc9aa7e4e669de04e3bf9da"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "columns",
  "key": "zerobounce_ambiguous_recoveries.evidence",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "evidence",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "idx",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_authorization_idx",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_authorization_idx",
   "d": "public.zerobounce_ambiguous_recoveries USING btree (authorization_key, state)",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_hash_check",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_hash_check",
   "d": "CHECK ((email_token_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_ops_check",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_ops_check",
   "d": "CHECK ((cardinality(superseded_operation_ids) > 0))",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_state_check",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''authorized''::text, ''consumed''::text, ''revoked''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_consumed_check",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_consumed_check",
   "d": "CHECK (((state = ''consumed''::text) = (consumed_at IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_pkey",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_email_token_hash_key",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_email_token_hash_key",
   "d": "UNIQUE (email_token_hash)",
   "ok": true
  }
 },
 {
  "tag": "0368_zerobounce_ambiguous_recovery",
  "kind": "cons",
  "key": "zerobounce_ambiguous_recoveries.zerobounce_ambiguous_recoveries_new_operation_id_fkey",
  "expected": {
   "t": "zerobounce_ambiguous_recoveries",
   "n": "zerobounce_ambiguous_recoveries_new_operation_id_fkey",
   "d": "FOREIGN KEY (new_operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "tables",
  "key": "serper_contact_page_lookups",
  "expected": {
   "t": "serper_contact_page_lookups",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.business_id",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.operation_key",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "operation_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.domain",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "domain",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.input_fingerprint",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "input_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.rule_version",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "rule_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.claim_token",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "claim_token",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.claim_expires_at",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "claim_expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.query_text",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "query_text",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.requested_at",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "requested_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.retrieved_at",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "retrieved_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.http_status",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "http_status",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.reported_credits",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "reported_credits",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.outcome_class",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "outcome_class",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.generation_id",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "generation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.expires_at",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.completed_at",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.id",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.status",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "cfb8e2fe9f11087de83e3d7f7aaf8107"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.endpoint",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "endpoint",
   "typ": "text",
   "nn": true,
   "def": "3f509b0e1e0c113ebe4d141a72aacb75"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.requests_used",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "requests_used",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.returned_fields",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "returned_fields",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.result_urls",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "result_urls",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.pages_read",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "pages_read",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.candidate_ids",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "candidate_ids",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "columns",
  "key": "serper_contact_page_lookups.created_at",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "idx",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_operation_key_uidx",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_operation_key_uidx",
   "d": "UNIQUE public.serper_contact_page_lookups USING btree (operation_key)",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "idx",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_one_claim_uidx",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_one_claim_uidx",
   "d": "UNIQUE public.serper_contact_page_lookups USING btree (business_id) WHERE (status = ''claimed''::text)",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "idx",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_business_idx",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_business_idx",
   "d": "public.serper_contact_page_lookups USING btree (business_id, created_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "cons",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_status_chk",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_status_chk",
   "d": "CHECK ((status = ANY (ARRAY[''claimed''::text, ''completed''::text, ''provider_failure''::text, ''abandoned''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "cons",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_outcome_chk",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_outcome_chk",
   "d": "CHECK (((outcome_class IS NULL) OR (outcome_class = ANY (ARRAY[''candidate_staged''::text, ''no_result''::text, ''no_first_party_url''::text, ''pages_unreadable''::text, ''pages_no_email''::text, ''no_role_email''::text, ''provider_failure''::text]))))",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "cons",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_done_chk",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_done_chk",
   "d": "CHECK (((status = ''claimed''::text) OR ((outcome_class IS NOT NULL) AND (completed_at IS NOT NULL) AND (expires_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "cons",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_pkey",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0369_serper_contact_page_lookups",
  "kind": "cons",
  "key": "serper_contact_page_lookups.serper_contact_page_lookups_business_id_fkey",
  "expected": {
   "t": "serper_contact_page_lookups",
   "n": "serper_contact_page_lookups_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "tables",
  "key": "inbound_acknowledgements",
  "expected": {
   "t": "inbound_acknowledgements",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.effect_id",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "effect_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.request_id",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.source_class",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "source_class",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.recipient_email",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "recipient_email",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.recipient_contact_id",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "recipient_contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.template_key",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "template_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.presentation_version",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "presentation_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.subject",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "subject",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.html_body",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "html_body",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.text_body",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "text_body",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.content_hash",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "content_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.blocked_reason",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "blocked_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.attempt_token",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "attempt_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.transport_message_id",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "transport_message_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.attempted_at",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "attempted_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.settled_at",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "settled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.id",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.purpose",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "purpose",
   "typ": "text",
   "nn": true,
   "def": "ab996ee3195e7491799c81d251dded9c"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.state",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "9c4f75b35bd31e3bea0fee7722b0f060"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.attempt_count",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.created_at",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "columns",
  "key": "inbound_acknowledgements.updated_at",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "idx",
  "key": "inbound_acknowledgements.inbound_acknowledgements_effect_uidx",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_effect_uidx",
   "d": "UNIQUE public.inbound_acknowledgements USING btree (effect_id)",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "idx",
  "key": "inbound_acknowledgements.inbound_acknowledgements_state_idx",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_state_idx",
   "d": "public.inbound_acknowledgements USING btree (state, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "cons",
  "key": "inbound_acknowledgements.inbound_acknowledgements_state_chk",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''prepared''::text, ''blocked''::text, ''attempting''::text, ''accepted''::text, ''uncertain''::text, ''failed''::text, ''suppressed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "cons",
  "key": "inbound_acknowledgements.inbound_acknowledgements_pkey",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "cons",
  "key": "inbound_acknowledgements.inbound_acknowledgements_effect_id_fkey",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_effect_id_fkey",
   "d": "FOREIGN KEY (effect_id) REFERENCES inbound_request_effects(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "cons",
  "key": "inbound_acknowledgements.inbound_acknowledgements_request_id_fkey",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_request_id_fkey",
   "d": "FOREIGN KEY (request_id) REFERENCES inbound_requests(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0370_inbound_acknowledgements",
  "kind": "cons",
  "key": "inbound_acknowledgements.inbound_acknowledgements_recipient_contact_id_fkey",
  "expected": {
   "t": "inbound_acknowledgements",
   "n": "inbound_acknowledgements_recipient_contact_id_fkey",
   "d": "FOREIGN KEY (recipient_contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0371_inbound_request_submitted_email",
  "kind": "columns",
  "key": "inbound_requests.submitted_email",
  "expected": {
   "t": "inbound_requests",
   "n": "submitted_email",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "tables",
  "key": "message_template_versions",
  "expected": {
   "t": "message_template_versions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_templates.content_version",
  "expected": {
   "t": "message_templates",
   "n": "content_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.template_id",
  "expected": {
   "t": "message_template_versions",
   "n": "template_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.version",
  "expected": {
   "t": "message_template_versions",
   "n": "version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.base_version",
  "expected": {
   "t": "message_template_versions",
   "n": "base_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.state",
  "expected": {
   "t": "message_template_versions",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.subject",
  "expected": {
   "t": "message_template_versions",
   "n": "subject",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.body",
  "expected": {
   "t": "message_template_versions",
   "n": "body",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.author_id",
  "expected": {
   "t": "message_template_versions",
   "n": "author_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.published_by",
  "expected": {
   "t": "message_template_versions",
   "n": "published_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.published_at",
  "expected": {
   "t": "message_template_versions",
   "n": "published_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.id",
  "expected": {
   "t": "message_template_versions",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "8e6463fcf14336c9b61f26102b68d2bb"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.created_at",
  "expected": {
   "t": "message_template_versions",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "columns",
  "key": "message_template_versions.updated_at",
  "expected": {
   "t": "message_template_versions",
   "n": "updated_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "idx",
  "key": "message_template_versions.message_template_versions_draft_uidx",
  "expected": {
   "t": "message_template_versions",
   "n": "message_template_versions_draft_uidx",
   "d": "UNIQUE public.message_template_versions USING btree (template_id) WHERE (state = ''draft''::text)",
   "ok": true
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "idx",
  "key": "message_template_versions.message_template_versions_published_uidx",
  "expected": {
   "t": "message_template_versions",
   "n": "message_template_versions_published_uidx",
   "d": "UNIQUE public.message_template_versions USING btree (template_id, version) WHERE (state = ''published''::text)",
   "ok": true
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "cons",
  "key": "message_template_versions.message_template_versions_state_chk",
  "expected": {
   "t": "message_template_versions",
   "n": "message_template_versions_state_chk",
   "d": "CHECK ((((state = ''draft''::text) AND (version IS NULL)) OR ((state = ''published''::text) AND (version IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "cons",
  "key": "message_template_versions.message_template_versions_pkey",
  "expected": {
   "t": "message_template_versions",
   "n": "message_template_versions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0372_message_template_versions",
  "kind": "cons",
  "key": "message_template_versions.message_template_versions_template_id_fkey",
  "expected": {
   "t": "message_template_versions",
   "n": "message_template_versions_template_id_fkey",
   "d": "FOREIGN KEY (template_id) REFERENCES message_templates(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "tables",
  "key": "partner_approval_deliveries",
  "expected": {
   "t": "partner_approval_deliveries",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.partner_id",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.generation",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "generation",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.kind",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.wait_reason",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "wait_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.locked_at",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "locked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.dispatch_started_at",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "dispatch_started_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.auth_action_id",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "auth_action_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.terminal_reason",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "terminal_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.id",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.state",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.attempts",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.next_attempt_at",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "next_attempt_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.created_at",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "columns",
  "key": "partner_approval_deliveries.updated_at",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "idx",
  "key": "partner_approval_deliveries.partner_approval_deliveries_partner_generation_uidx",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_approval_deliveries_partner_generation_uidx",
   "d": "UNIQUE public.partner_approval_deliveries USING btree (partner_id, generation)",
   "ok": true
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "idx",
  "key": "partner_approval_deliveries.partner_approval_deliveries_due_idx",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_approval_deliveries_due_idx",
   "d": "public.partner_approval_deliveries USING btree (next_attempt_at) WHERE (state = ANY (ARRAY[''pending''::text, ''waiting''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "cons",
  "key": "partner_approval_deliveries.partner_approval_deliveries_partner_id_fkey",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_approval_deliveries_partner_id_fkey",
   "d": "FOREIGN KEY (partner_id) REFERENCES partners(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "cons",
  "key": "partner_approval_deliveries.partner_approval_deliveries_kind_chk",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_approval_deliveries_kind_chk",
   "d": "CHECK ((kind = ANY (ARRAY[''invite''::text, ''welcome''::text, ''affiliate_welcome''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "cons",
  "key": "partner_approval_deliveries.partner_approval_deliveries_state_chk",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_approval_deliveries_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''waiting''::text, ''attempting''::text, ''sent''::text, ''failed''::text, ''ambiguous''::text, ''no_recipient''::text, ''superseded''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0373_partner_approval_deliveries",
  "kind": "cons",
  "key": "partner_approval_deliveries.partner_approval_deliveries_pkey",
  "expected": {
   "t": "partner_approval_deliveries",
   "n": "partner_approval_deliveries_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "tables",
  "key": "ghl_provider_event_receipts",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "tables",
  "key": "ghl_appointment_state",
  "expected": {
   "t": "ghl_appointment_state",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.authority_version",
  "expected": {
   "t": "contact_provider_projections",
   "n": "authority_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.desired_generation",
  "expected": {
   "t": "contact_provider_projections",
   "n": "desired_generation",
   "typ": "bigint",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.claimed_generation",
  "expected": {
   "t": "contact_provider_projections",
   "n": "claimed_generation",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.settled_generation",
  "expected": {
   "t": "contact_provider_projections",
   "n": "settled_generation",
   "typ": "bigint",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.export_disposition",
  "expected": {
   "t": "contact_provider_projections",
   "n": "export_disposition",
   "typ": "text",
   "nn": true,
   "def": "27b4b093587421cd098bd8f6ac843d7a"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.export_reason",
  "expected": {
   "t": "contact_provider_projections",
   "n": "export_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.source_kind",
  "expected": {
   "t": "contact_provider_projections",
   "n": "source_kind",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.dispatch_count",
  "expected": {
   "t": "contact_provider_projections",
   "n": "dispatch_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.deferral_count",
  "expected": {
   "t": "contact_provider_projections",
   "n": "deferral_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.dispatch_state",
  "expected": {
   "t": "contact_provider_projections",
   "n": "dispatch_state",
   "typ": "text",
   "nn": true,
   "def": "3efd06564e0691c4ca7f3df332cbb312"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.dispatch_operation_id",
  "expected": {
   "t": "contact_provider_projections",
   "n": "dispatch_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.last_dispatch_at",
  "expected": {
   "t": "contact_provider_projections",
   "n": "last_dispatch_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.component_receipts",
  "expected": {
   "t": "contact_provider_projections",
   "n": "component_receipts",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.superseded_by",
  "expected": {
   "t": "contact_provider_projections",
   "n": "superseded_by",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "contact_provider_projections.superseded_at",
  "expected": {
   "t": "contact_provider_projections",
   "n": "superseded_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.event_key",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "event_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.event_type",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "event_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.claim_token",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.lease_expires_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "lease_expires_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.location_id",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "location_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.calendar_id",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "calendar_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.remote_event_id",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "remote_event_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.appointment_id",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "appointment_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.ghl_contact_id",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "ghl_contact_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.event_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "event_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.claimed_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "claimed_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.applied_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "applied_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.failed_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "failed_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.last_error",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.id",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.provider",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "provider",
   "typ": "text",
   "nn": true,
   "def": "15ce9de402c7b5475e117a4ba70b8731"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.state",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "eb3d3468b697e2759afad10809c99cb5"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.delivery_count",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "delivery_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.attempt_count",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.received_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "received_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.appointment_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "appointment_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.ghl_contact_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "ghl_contact_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.calendar_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "calendar_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.location_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "location_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.status",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.start_time",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "start_time",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.end_time",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "end_time",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.last_event_at",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "last_event_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.last_receipt_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "last_receipt_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.reschedule_count",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "reschedule_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.created_at",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.updated_at",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "updated_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.payload_fingerprint",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "payload_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.effect_applied_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "effect_applied_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.collision_count",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "collision_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.last_collision_fingerprint",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "last_collision_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.last_collision_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "last_collision_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "columns",
  "key": "ghl_appointment_state.booked_effect_receipt_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "booked_effect_receipt_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "idx",
  "key": "ghl_provider_event_receipts.ghl_provider_event_receipts_open_idx",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "ghl_provider_event_receipts_open_idx",
   "d": "public.ghl_provider_event_receipts USING btree (state, received_at) WHERE (state = ANY (ARRAY[''received''::text, ''claimed''::text, ''failed''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "idx",
  "key": "contact_provider_projections.contact_provider_projections_open_contact_uidx",
  "expected": {
   "t": "contact_provider_projections",
   "n": "contact_provider_projections_open_contact_uidx",
   "d": "UNIQUE public.contact_provider_projections USING btree (contact_id, provider) WHERE ((state = ANY (ARRAY[''pending''::text, ''retry''::text, ''processing''::text])) AND (authority_version IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "idx",
  "key": "contact_provider_projections.contact_provider_projections_eligible_idx",
  "expected": {
   "t": "contact_provider_projections",
   "n": "contact_provider_projections_eligible_idx",
   "d": "public.contact_provider_projections USING btree (provider, next_attempt_at, created_at) WHERE ((state = ANY (ARRAY[''pending''::text, ''retry''::text])) AND (export_disposition = ANY (ARRAY[''current_intake''::text, ''linked_update''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "idx",
  "key": "contact_provider_projections.contact_provider_projections_processing_lease_idx",
  "expected": {
   "t": "contact_provider_projections",
   "n": "contact_provider_projections_processing_lease_idx",
   "d": "public.contact_provider_projections USING btree (provider, lease_expires_at) WHERE (state = ''processing''::text)",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "idx",
  "key": "ghl_provider_event_receipts.ghl_provider_event_receipts_key_uidx",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "ghl_provider_event_receipts_key_uidx",
   "d": "UNIQUE public.ghl_provider_event_receipts USING btree (provider, event_key)",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "idx",
  "key": "ghl_appointment_state.ghl_appointment_state_contact_idx",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "ghl_appointment_state_contact_idx",
   "d": "public.ghl_appointment_state USING btree (ghl_contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "cons",
  "key": "ghl_provider_event_receipts.ghl_provider_event_receipts_state_chk",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "ghl_provider_event_receipts_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''received''::text, ''claimed''::text, ''applied''::text, ''failed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "cons",
  "key": "ghl_provider_event_receipts.ghl_provider_event_receipts_pkey",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "ghl_provider_event_receipts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "cons",
  "key": "ghl_appointment_state.ghl_appointment_state_pkey",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "ghl_appointment_state_pkey",
   "d": "PRIMARY KEY (appointment_id)",
   "ok": true
  }
 },
 {
  "tag": "0374_ghl_projection_generation_authority",
  "kind": "cons",
  "key": "ghl_appointment_state.ghl_appointment_state_status_chk",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "ghl_appointment_state_status_chk",
   "d": "CHECK ((status = ANY (ARRAY[''booked''::text, ''rescheduled''::text, ''updated''::text, ''showed''::text, ''canceled''::text, ''no_show''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "tables",
  "key": "ghl_projection_operations",
  "expected": {
   "t": "ghl_projection_operations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.id",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.projection_id",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "projection_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.contact_id",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.claim_token",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.generation",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "generation",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.operation_class",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "operation_class",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.method",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "method",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.http_status",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "http_status",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.identity",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "identity",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.state",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "96b666e63f65c9aefc87f3cea8441f38"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.settled_at",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "settled_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_projection_operations.created_at",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.payload_fingerprint",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "payload_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.effect_applied_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "effect_applied_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "idx",
  "key": "ghl_projection_operations.ghl_projection_operations_projection_idx",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "ghl_projection_operations_projection_idx",
   "d": "public.ghl_projection_operations USING btree (projection_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "idx",
  "key": "ghl_projection_operations.ghl_projection_operations_contact_idx",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "ghl_projection_operations_contact_idx",
   "d": "public.ghl_projection_operations USING btree (contact_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "cons",
  "key": "ghl_projection_operations.ghl_projection_operations_state_chk",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "ghl_projection_operations_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''reserved''::text, ''ok''::text, ''http_error''::text, ''ambiguous''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0375_ghl_projection_operations_and_intake_evidence",
  "kind": "cons",
  "key": "ghl_projection_operations.ghl_projection_operations_pkey",
  "expected": {
   "t": "ghl_projection_operations",
   "n": "ghl_projection_operations_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "tables",
  "key": "ghl_webhook_effect_steps",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.receipt_id",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "receipt_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.step_key",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "step_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.step_token",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "step_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.lease_expires_at",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.result",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "result",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.completed_at",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.state",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "412b424d07d3e1e0d1cf66fe0bdfee56"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.attempt_count",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_webhook_effect_steps.started_at",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "started_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.collision_count",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "collision_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.last_collision_fingerprint",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "last_collision_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_provider_event_receipts.last_collision_at",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "last_collision_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "columns",
  "key": "ghl_appointment_state.booked_effect_receipt_id",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "booked_effect_receipt_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "cons",
  "key": "ghl_webhook_effect_steps.ghl_webhook_effect_steps_state_chk",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "ghl_webhook_effect_steps_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''running''::text, ''done''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "cons",
  "key": "ghl_webhook_effect_steps.ghl_webhook_effect_steps_pk",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "ghl_webhook_effect_steps_pk",
   "d": "PRIMARY KEY (receipt_id, step_key)",
   "ok": true
  }
 },
 {
  "tag": "0376_ghl_webhook_effect_steps_and_appointment_booked_owner",
  "kind": "cons",
  "key": "ghl_webhook_effect_steps.ghl_webhook_effect_steps_receipt_id_fkey",
  "expected": {
   "t": "ghl_webhook_effect_steps",
   "n": "ghl_webhook_effect_steps_receipt_id_fkey",
   "d": "FOREIGN KEY (receipt_id) REFERENCES ghl_provider_event_receipts(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "tables",
  "key": "ghl_workflow_handoff_dispatches",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.idempotency_key",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "idempotency_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.workflow_key",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "workflow_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.ghl_contact_id",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "ghl_contact_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.settled_at",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "settled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.state",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "ccaa31b563fccfc11e0b2638177f7637"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.attempt_count",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "columns",
  "key": "ghl_workflow_handoff_dispatches.started_at",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "started_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "cons",
  "key": "ghl_workflow_handoff_dispatches.ghl_workflow_handoff_dispatches_state_chk",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "ghl_workflow_handoff_dispatches_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''started''::text, ''accepted''::text, ''refused''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0377_ghl_workflow_handoff_dispatches",
  "kind": "cons",
  "key": "ghl_workflow_handoff_dispatches.ghl_workflow_handoff_dispatches_pkey",
  "expected": {
   "t": "ghl_workflow_handoff_dispatches",
   "n": "ghl_workflow_handoff_dispatches_pkey",
   "d": "PRIMARY KEY (idempotency_key)",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "tables",
  "key": "followup_effect_receipts",
  "expected": {
   "t": "followup_effect_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.state",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "ccaa31b563fccfc11e0b2638177f7637"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "workflow_runs.occurrence_key",
  "expected": {
   "t": "workflow_runs",
   "n": "occurrence_key",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "workflow_runs.input_pin",
  "expected": {
   "t": "workflow_runs",
   "n": "input_pin",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "workflow_runs.lease_token",
  "expected": {
   "t": "workflow_runs",
   "n": "lease_token",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "workflow_runs.lease_expires_at",
  "expected": {
   "t": "workflow_runs",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.effect_key",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "effect_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.owner_kind",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "owner_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.owner_id",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "owner_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.channel",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "channel",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.detail",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "detail",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.settled_at",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "settled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.created_at",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.request_fingerprint",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "request_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "columns",
  "key": "followup_effect_receipts.attempt_count",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "idx",
  "key": "ghl_appointment_state.ghl_appointment_state_open_idx",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "ghl_appointment_state_open_idx",
   "d": "public.ghl_appointment_state USING btree (ghl_contact_id, start_time) WHERE (status <> ALL (ARRAY[''showed''::text, ''canceled''::text, ''no_show''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "idx",
  "key": "workflow_runs.workflow_runs_occurrence_uidx",
  "expected": {
   "t": "workflow_runs",
   "n": "workflow_runs_occurrence_uidx",
   "d": "UNIQUE public.workflow_runs USING btree (workflow_id, occurrence_key) WHERE (occurrence_key IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "idx",
  "key": "workflow_runs.workflow_runs_due_idx",
  "expected": {
   "t": "workflow_runs",
   "n": "workflow_runs_due_idx",
   "d": "public.workflow_runs USING btree (next_run_at) WHERE (status = ''waiting''::text)",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "idx",
  "key": "followup_effect_receipts.followup_effect_receipts_owner_idx",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "followup_effect_receipts_owner_idx",
   "d": "public.followup_effect_receipts USING btree (owner_kind, owner_id)",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "cons",
  "key": "ghl_appointment_state.ghl_appointment_state_status_chk",
  "expected": {
   "t": "ghl_appointment_state",
   "n": "ghl_appointment_state_status_chk",
   "d": "CHECK ((status = ANY (ARRAY[''booked''::text, ''rescheduled''::text, ''updated''::text, ''showed''::text, ''canceled''::text, ''no_show''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "cons",
  "key": "followup_effect_receipts.followup_effect_receipts_state_chk",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "followup_effect_receipts_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''started''::text, ''accepted''::text, ''refused''::text, ''unknown''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0378_stage4c2_appointment_followup_authority",
  "kind": "cons",
  "key": "followup_effect_receipts.followup_effect_receipts_pkey",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "followup_effect_receipts_pkey",
   "d": "PRIMARY KEY (effect_key)",
   "ok": true
  }
 },
 {
  "tag": "0379_stage4c2_correction_pass",
  "kind": "columns",
  "key": "workflow_runs.input_context",
  "expected": {
   "t": "workflow_runs",
   "n": "input_context",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0379_stage4c2_correction_pass",
  "kind": "columns",
  "key": "followup_effect_receipts.request_fingerprint",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "request_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0379_stage4c2_correction_pass",
  "kind": "columns",
  "key": "followup_effect_receipts.attempt_count",
  "expected": {
   "t": "followup_effect_receipts",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "tables",
  "key": "underwriting_condition_chases",
  "expected": {
   "t": "underwriting_condition_chases",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.created_by",
  "expected": {
   "t": "underwriting_conditions",
   "n": "created_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.updated_by",
  "expected": {
   "t": "underwriting_conditions",
   "n": "updated_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.waived_by",
  "expected": {
   "t": "underwriting_conditions",
   "n": "waived_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.reversed_at",
  "expected": {
   "t": "underwriting_conditions",
   "n": "reversed_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.reversed_by",
  "expected": {
   "t": "underwriting_conditions",
   "n": "reversed_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.reversal_reason",
  "expected": {
   "t": "underwriting_conditions",
   "n": "reversal_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.superseded_at",
  "expected": {
   "t": "underwriting_conditions",
   "n": "superseded_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.superseded_by",
  "expected": {
   "t": "underwriting_conditions",
   "n": "superseded_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.superseded_reason",
  "expected": {
   "t": "underwriting_conditions",
   "n": "superseded_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_conditions.automation_key",
  "expected": {
   "t": "underwriting_conditions",
   "n": "automation_key",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.deal_id",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.channel",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "channel",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.recipient_email",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "recipient_email",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.recipient_name",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "recipient_name",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.last_reason",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "last_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.last_attempt_at",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "last_attempt_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.sent_at",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "sent_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.id",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "98554774ee2fee43e083d34c92fcff6f"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.status",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "b6497fe46d0afc6ff570e400b7bc8d4d"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.attempts",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.created_at",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "created_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.updated_at",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "updated_at",
   "typ": "timestamp without time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.recipient_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "recipient_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.obligation_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "obligation_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.sent_recipient_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "sent_recipient_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.sent_obligation_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "sent_obligation_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "columns",
  "key": "underwriting_condition_chases.next_check_at",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "next_check_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "idx",
  "key": "underwriting_conditions.uq_uw_conditions_automation_key",
  "expected": {
   "t": "underwriting_conditions",
   "n": "uq_uw_conditions_automation_key",
   "d": "UNIQUE public.underwriting_conditions USING btree (deal_id, automation_key) WHERE (automation_key IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "cons",
  "key": "underwriting_condition_chases.chk_uw_condition_chases_status",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "chk_uw_condition_chases_status",
   "d": "CHECK ((status = ANY (ARRAY[''owed''::text, ''sending''::text, ''sent''::text, ''not_applicable''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "cons",
  "key": "underwriting_condition_chases.underwriting_condition_chases_pkey",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "underwriting_condition_chases_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "cons",
  "key": "underwriting_condition_chases.uq_uw_condition_chases_deal_channel",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "uq_uw_condition_chases_deal_channel",
   "d": "UNIQUE (deal_id, channel)",
   "ok": true
  }
 },
 {
  "tag": "0380_stage5_underwriting_condition_integrity",
  "kind": "cons",
  "key": "underwriting_condition_chases.underwriting_condition_chases_deal_id_fkey",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "underwriting_condition_chases_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0381_stage5_condition_chase_versioning",
  "kind": "columns",
  "key": "underwriting_condition_chases.recipient_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "recipient_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0381_stage5_condition_chase_versioning",
  "kind": "columns",
  "key": "underwriting_condition_chases.obligation_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "obligation_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0381_stage5_condition_chase_versioning",
  "kind": "columns",
  "key": "underwriting_condition_chases.sent_recipient_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "sent_recipient_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0381_stage5_condition_chase_versioning",
  "kind": "columns",
  "key": "underwriting_condition_chases.sent_obligation_version",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "sent_obligation_version",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0381_stage5_condition_chase_versioning",
  "kind": "columns",
  "key": "underwriting_condition_chases.next_check_at",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "next_check_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0381_stage5_condition_chase_versioning",
  "kind": "idx",
  "key": "underwriting_condition_chases.idx_uw_condition_chases_owed_next",
  "expected": {
   "t": "underwriting_condition_chases",
   "n": "idx_uw_condition_chases_owed_next",
   "d": "public.underwriting_condition_chases USING btree (next_check_at, id) WHERE (status = ''owed''::text)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "website_lifecycle_config_revisions",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "website_warm_revisions",
  "expected": {
   "t": "website_warm_revisions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "website_lifecycle_intents",
  "expected": {
   "t": "website_lifecycle_intents",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "website_lifecycle_admissions",
  "expected": {
   "t": "website_lifecycle_admissions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "website_email_send_receipts",
  "expected": {
   "t": "website_email_send_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "gmail_mailbox_reader_state",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "tables",
  "key": "website_inbound_evidence",
  "expected": {
   "t": "website_inbound_evidence",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.revision",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.sender_account",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "sender_account",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.eligibility_starts_at",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "eligibility_starts_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.config_hash",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "config_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.created_by",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "created_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.note",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "note",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.id",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "cab95e02bb08854022d8c8059fed5503"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.status",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "032cd0831e00bde5d89d95eeb9528422"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.source_program_map",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "source_program_map",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.sender_category",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "sender_category",
   "typ": "text",
   "nn": true,
   "def": "84863b8ac116cbbd255277c204d6824b"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.daily_limit",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "daily_limit",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_config_revisions.created_at",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.program",
  "expected": {
   "t": "website_warm_revisions",
   "n": "program",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.source_sequence_id",
  "expected": {
   "t": "website_warm_revisions",
   "n": "source_sequence_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.communication_purpose",
  "expected": {
   "t": "website_warm_revisions",
   "n": "communication_purpose",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.snapshot",
  "expected": {
   "t": "website_warm_revisions",
   "n": "snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.snapshot_hash",
  "expected": {
   "t": "website_warm_revisions",
   "n": "snapshot_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.created_by",
  "expected": {
   "t": "website_warm_revisions",
   "n": "created_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.approved_by",
  "expected": {
   "t": "website_warm_revisions",
   "n": "approved_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.approved_at",
  "expected": {
   "t": "website_warm_revisions",
   "n": "approved_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.id",
  "expected": {
   "t": "website_warm_revisions",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "783ef1a63d2ac582d54f25e41afa7881"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.unsupported_steps",
  "expected": {
   "t": "website_warm_revisions",
   "n": "unsupported_steps",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.state",
  "expected": {
   "t": "website_warm_revisions",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "186a391358656bb143bed327b3632761"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_warm_revisions.created_at",
  "expected": {
   "t": "website_warm_revisions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.occurrence_key",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "occurrence_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.program",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "program",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.source_category",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "source_category",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.source_type",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "source_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.contact_id",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.reason",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.consent_basis",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "consent_basis",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.consent_event_key",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "consent_event_key",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.email_token_hash",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "email_token_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.email_generation",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "email_generation",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.manifest_version",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "manifest_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.manifest_hash",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "manifest_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.config_revision_id",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "config_revision_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.warm_revision_id",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "warm_revision_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.id",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "9258a91b8865306e159ea1cf0f77f5bb"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.state",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "7c9dedd853bcf2b19e210667336cb6a1"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.created_at",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_intents.updated_at",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.intent_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "intent_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.enrollment_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "enrollment_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.contact_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.program",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "program",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.request_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "request_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.warm_revision_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "warm_revision_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.warm_revision_hash",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "warm_revision_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.config_revision_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "config_revision_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.email_token_hash",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.email_generation",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "email_generation",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.consent_basis",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "consent_basis",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.consent_event_key",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "consent_event_key",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.revoked_reason",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "revoked_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.revoked_at",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "7b91f3d356b93f0e7e734997b7d9f1e5"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.channel",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "channel",
   "typ": "text",
   "nn": true,
   "def": "b67a248b52b38f978a933b263ffad1ba"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.entry_event_id",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "entry_event_id",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.state",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "cfaf8d9e8ae4be644c6e743d4de4ac24"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_lifecycle_admissions.created_at",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "sequence_enrollments.website_admission_id",
  "expected": {
   "t": "sequence_enrollments",
   "n": "website_admission_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.idempotency_key",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "idempotency_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.admission_id",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "admission_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.contact_id",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.rfc_message_id",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "rfc_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.provider_account",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "provider_account",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.provider_message_id",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "provider_message_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.provider_thread_id",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "provider_thread_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.from_address",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "from_address",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.reply_to",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "reply_to",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.purpose",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "purpose",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.recipient_token_hash",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "recipient_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.recipient_generation",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "recipient_generation",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.capacity_day",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "capacity_day",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.capacity_scope",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "capacity_scope",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.id",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "78f155d194ff5893fd95946e5455b777"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.step_order",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "step_order",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.outcome",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "outcome",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.unsent_attempts",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "unsent_attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.created_at",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_email_send_receipts.updated_at",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.account_email",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "account_email",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.history_cursor",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "history_cursor",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.account_fingerprint",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "account_fingerprint",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.lease_token",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "lease_token",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.lease_expires_at",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.last_success_at",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "last_success_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.last_error",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.state",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "032cd0831e00bde5d89d95eeb9528422"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.updated_at",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.account_email",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "account_email",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.provider_message_id",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "provider_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.thread_id",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "thread_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.rfc_message_id",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "rfc_message_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.kind",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.state",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.reason",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.send_receipt_id",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "send_receipt_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.contact_id",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.evidence_hash",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "evidence_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.received_at",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "received_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.id",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "8361fcce0c8c7b38a4711757f2351ed5"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "website_inbound_evidence.created_at",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.phase7_generation",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "phase7_generation",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.phase7_history_complete",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "phase7_history_complete",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_intents.website_lifecycle_intents_occurrence_program_uidx",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_occurrence_program_uidx",
   "d": "UNIQUE public.website_lifecycle_intents USING btree (occurrence_key, program)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_intents.website_lifecycle_intents_state_idx",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_state_idx",
   "d": "public.website_lifecycle_intents USING btree (state, id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_config_revisions.website_lifecycle_config_revisions_revision_uidx",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "website_lifecycle_config_revisions_revision_uidx",
   "d": "UNIQUE public.website_lifecycle_config_revisions USING btree (revision)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_warm_revisions.website_warm_revisions_program_hash_uidx",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_program_hash_uidx",
   "d": "UNIQUE public.website_warm_revisions USING btree (program, snapshot_hash)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_intent_uidx",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_intent_uidx",
   "d": "UNIQUE public.website_lifecycle_admissions USING btree (intent_id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_enrollment_uidx",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_enrollment_uidx",
   "d": "UNIQUE public.website_lifecycle_admissions USING btree (enrollment_id) WHERE (enrollment_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_journey_uidx",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_journey_uidx",
   "d": "UNIQUE public.website_lifecycle_admissions USING btree (contact_id, program) WHERE (state = ANY (ARRAY[''active''::text, ''completed''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_state_idx",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_state_idx",
   "d": "public.website_lifecycle_admissions USING btree (state, contact_id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "sequence_enrollments.sequence_enrollments_website_admission_idx",
  "expected": {
   "t": "sequence_enrollments",
   "n": "sequence_enrollments_website_admission_idx",
   "d": "public.sequence_enrollments USING btree (website_admission_id) WHERE (website_admission_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_email_send_receipts.website_email_send_receipts_key_uidx",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_key_uidx",
   "d": "UNIQUE public.website_email_send_receipts USING btree (idempotency_key)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_email_send_receipts.website_email_send_receipts_rfc_uidx",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_rfc_uidx",
   "d": "UNIQUE public.website_email_send_receipts USING btree (rfc_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_email_send_receipts.website_email_send_receipts_thread_idx",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_thread_idx",
   "d": "public.website_email_send_receipts USING btree (provider_account, provider_thread_id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_inbound_evidence.website_inbound_evidence_message_uidx",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_message_uidx",
   "d": "UNIQUE public.website_inbound_evidence USING btree (account_email, provider_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "idx",
  "key": "website_inbound_evidence.website_inbound_evidence_state_idx",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_state_idx",
   "d": "public.website_inbound_evidence USING btree (state, id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_inbound_evidence.website_inbound_evidence_state_chk",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''applied''::text, ''unapplied''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_inbound_evidence.website_inbound_evidence_pkey",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_inbound_evidence.website_inbound_evidence_send_receipt_id_fkey",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_send_receipt_id_fkey",
   "d": "FOREIGN KEY (send_receipt_id) REFERENCES website_email_send_receipts(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_inbound_evidence.website_inbound_evidence_contact_id_fkey",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_config_revisions.website_lifecycle_config_revisions_status_chk",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "website_lifecycle_config_revisions_status_chk",
   "d": "CHECK ((status = ANY (ARRAY[''closed''::text, ''open''::text, ''revoked''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_config_revisions.website_lifecycle_config_revisions_hash_chk",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "website_lifecycle_config_revisions_hash_chk",
   "d": "CHECK ((config_hash ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_config_revisions.website_lifecycle_config_revisions_pkey",
  "expected": {
   "t": "website_lifecycle_config_revisions",
   "n": "website_lifecycle_config_revisions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_program_chk",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_program_chk",
   "d": "CHECK ((program = ANY (ARRAY[''requested_followup''::text, ''nurture''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_state_chk",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''inactive''::text, ''approved''::text, ''retired''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_purpose_chk",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_purpose_chk",
   "d": "CHECK ((communication_purpose = ANY (ARRAY[''human_response''::text, ''transactional''::text, ''promotional''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_hash_chk",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_hash_chk",
   "d": "CHECK ((snapshot_hash ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_approved_chk",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_approved_chk",
   "d": "CHECK (((state <> ''approved''::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_pkey",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_warm_revisions.website_warm_revisions_source_sequence_id_fkey",
  "expected": {
   "t": "website_warm_revisions",
   "n": "website_warm_revisions_source_sequence_id_fkey",
   "d": "FOREIGN KEY (source_sequence_id) REFERENCES follow_up_sequences(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_intents.website_lifecycle_intents_program_chk",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_program_chk",
   "d": "CHECK ((program = ANY (ARRAY[''requested_followup''::text, ''nurture''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_intents.website_lifecycle_intents_state_chk",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''held''::text, ''admitted''::text, ''refused''::text, ''cancelled''::text, ''completed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_intents.website_lifecycle_intents_pkey",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_intents.website_lifecycle_intents_contact_id_fkey",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_intents.website_lifecycle_intents_config_revision_id_fkey",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_config_revision_id_fkey",
   "d": "FOREIGN KEY (config_revision_id) REFERENCES website_lifecycle_config_revisions(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_intents.website_lifecycle_intents_warm_revision_id_fkey",
  "expected": {
   "t": "website_lifecycle_intents",
   "n": "website_lifecycle_intents_warm_revision_id_fkey",
   "d": "FOREIGN KEY (warm_revision_id) REFERENCES website_warm_revisions(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_channel_chk",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_channel_chk",
   "d": "CHECK ((channel = ''email''::text))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_state_chk",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''active''::text, ''revoked''::text, ''completed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_hash_chk",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_hash_chk",
   "d": "CHECK ((warm_revision_hash ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_pkey",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_intent_id_fkey",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_intent_id_fkey",
   "d": "FOREIGN KEY (intent_id) REFERENCES website_lifecycle_intents(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_contact_id_fkey",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_warm_revision_id_fkey",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_warm_revision_id_fkey",
   "d": "FOREIGN KEY (warm_revision_id) REFERENCES website_warm_revisions(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_lifecycle_admissions.website_lifecycle_admissions_config_revision_id_fkey",
  "expected": {
   "t": "website_lifecycle_admissions",
   "n": "website_lifecycle_admissions_config_revision_id_fkey",
   "d": "FOREIGN KEY (config_revision_id) REFERENCES website_lifecycle_config_revisions(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "sequence_enrollments.sequence_enrollments_website_admission_id_fk",
  "expected": {
   "t": "sequence_enrollments",
   "n": "sequence_enrollments_website_admission_id_fk",
   "d": "FOREIGN KEY (website_admission_id) REFERENCES website_lifecycle_admissions(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_email_send_receipts.website_email_send_receipts_outcome_chk",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_outcome_chk",
   "d": "CHECK ((outcome = ANY (ARRAY[''pending''::text, ''accepted''::text, ''unsent''::text, ''uncertain''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_email_send_receipts.website_email_send_receipts_pkey",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_email_send_receipts.website_email_send_receipts_admission_id_fkey",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_admission_id_fkey",
   "d": "FOREIGN KEY (admission_id) REFERENCES website_lifecycle_admissions(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_email_send_receipts.website_email_send_receipts_contact_id_fkey",
  "expected": {
   "t": "website_email_send_receipts",
   "n": "website_email_send_receipts_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "gmail_mailbox_reader_state.gmail_mailbox_reader_state_state_chk",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "gmail_mailbox_reader_state_state_chk",
   "d": "CHECK ((state = ANY (ARRAY[''closed''::text, ''active''::text, ''needs_resync''::text, ''revoked''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "gmail_mailbox_reader_state.gmail_mailbox_reader_state_pkey",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "gmail_mailbox_reader_state_pkey",
   "d": "PRIMARY KEY (account_email)",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "website_inbound_evidence.website_inbound_evidence_kind_chk",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "website_inbound_evidence_kind_chk",
   "d": "CHECK ((kind = ANY (ARRAY[''reply''::text, ''bounce''::text, ''auto_reply''::text, ''other''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0382_website_email_lifecycle",
  "kind": "cons",
  "key": "communication_events.communication_events_provider_gmail_chk",
  "expected": {
   "t": "communication_events",
   "n": "communication_events_provider_gmail_chk",
   "d": "CHECK (((provider IS NULL) OR (provider = ANY (ARRAY[''ghl''::text, ''smtp''::text, ''gmail''::text, ''twilio''::text, ''internal''::text, ''manual''::text]))))",
   "ok": true
  }
 },
 {
  "tag": "0383_sunbiz_entities_contact_evidence_index",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_contact_evidence_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_contact_evidence_idx",
   "d": "public.sunbiz_entities USING btree (filing_number) WHERE ((website IS NOT NULL) OR (email IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "tables",
  "key": "partner_applications",
  "expected": {
   "t": "partner_applications",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "tables",
  "key": "partner_public_policy_versions",
  "expected": {
   "t": "partner_public_policy_versions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "tables",
  "key": "partner_introductions",
  "expected": {
   "t": "partner_introductions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.inbound_request_id",
  "expected": {
   "t": "partner_applications",
   "n": "inbound_request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.partner_id",
  "expected": {
   "t": "partner_applications",
   "n": "partner_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.mailbox",
  "expected": {
   "t": "partner_applications",
   "n": "mailbox",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.path",
  "expected": {
   "t": "partner_applications",
   "n": "path",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.profession",
  "expected": {
   "t": "partner_applications",
   "n": "profession",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.id",
  "expected": {
   "t": "partner_applications",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.answers",
  "expected": {
   "t": "partner_applications",
   "n": "answers",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.consent_version",
  "expected": {
   "t": "partner_applications",
   "n": "consent_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.consent_text_sha256",
  "expected": {
   "t": "partner_applications",
   "n": "consent_text_sha256",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.consent_purpose",
  "expected": {
   "t": "partner_applications",
   "n": "consent_purpose",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.marketing_disclosure_id",
  "expected": {
   "t": "partner_applications",
   "n": "marketing_disclosure_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.source_page",
  "expected": {
   "t": "partner_applications",
   "n": "source_page",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.schema_version",
  "expected": {
   "t": "partner_applications",
   "n": "schema_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.decided_by",
  "expected": {
   "t": "partner_applications",
   "n": "decided_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.decided_at",
  "expected": {
   "t": "partner_applications",
   "n": "decided_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.decision_note",
  "expected": {
   "t": "partner_applications",
   "n": "decision_note",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.schedule_reference",
  "expected": {
   "t": "partner_applications",
   "n": "schedule_reference",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.consent_accepted_at",
  "expected": {
   "t": "partner_applications",
   "n": "consent_accepted_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.marketing_opt_in",
  "expected": {
   "t": "partner_applications",
   "n": "marketing_opt_in",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.acquisition",
  "expected": {
   "t": "partner_applications",
   "n": "acquisition",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.review_status",
  "expected": {
   "t": "partner_applications",
   "n": "review_status",
   "typ": "text",
   "nn": true,
   "def": "8bb5cff7d7850f70c49ae18cb60d016c"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.revision",
  "expected": {
   "t": "partner_applications",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.created_at",
  "expected": {
   "t": "partner_applications",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_applications.updated_at",
  "expected": {
   "t": "partner_applications",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.partner_id",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.idempotency_key",
  "expected": {
   "t": "partner_introductions",
   "n": "idempotency_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.request_fingerprint",
  "expected": {
   "t": "partner_introductions",
   "n": "request_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.business_name",
  "expected": {
   "t": "partner_introductions",
   "n": "business_name",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.contact_name",
  "expected": {
   "t": "partner_introductions",
   "n": "contact_name",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.contact_email",
  "expected": {
   "t": "partner_introductions",
   "n": "contact_email",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.contact_phone",
  "expected": {
   "t": "partner_introductions",
   "n": "contact_phone",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.website",
  "expected": {
   "t": "partner_introductions",
   "n": "website",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.context",
  "expected": {
   "t": "partner_introductions",
   "n": "context",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.contact_id",
  "expected": {
   "t": "partner_introductions",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.referral_id",
  "expected": {
   "t": "partner_introductions",
   "n": "referral_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.permission_version",
  "expected": {
   "t": "partner_introductions",
   "n": "permission_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.permission_text_sha256",
  "expected": {
   "t": "partner_introductions",
   "n": "permission_text_sha256",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.submitted_by_user_id",
  "expected": {
   "t": "partner_introductions",
   "n": "submitted_by_user_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.review_reason",
  "expected": {
   "t": "partner_introductions",
   "n": "review_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.id",
  "expected": {
   "t": "partner_introductions",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.permission_confirmed_at",
  "expected": {
   "t": "partner_introductions",
   "n": "permission_confirmed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.review_state",
  "expected": {
   "t": "partner_introductions",
   "n": "review_state",
   "typ": "text",
   "nn": true,
   "def": "8bb5cff7d7850f70c49ae18cb60d016c"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.created_at",
  "expected": {
   "t": "partner_introductions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.updated_at",
  "expected": {
   "t": "partner_introductions",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.policy_key",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "policy_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.version",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.share_percent",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "share_percent",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.schedule_reference",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "schedule_reference",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.copy_version",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "copy_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.created_by",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "created_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.approved_by",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "approved_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.approved_at",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "approved_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.revoked_by",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "revoked_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.revoked_at",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.id",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.status",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "c248d674101d8b24c97279095c3a6dde"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_public_policy_versions.created_at",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.revision",
  "expected": {
   "t": "partner_introductions",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.decided_by",
  "expected": {
   "t": "partner_introductions",
   "n": "decided_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.decided_at",
  "expected": {
   "t": "partner_introductions",
   "n": "decided_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.decision_note",
  "expected": {
   "t": "partner_introductions",
   "n": "decision_note",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.completion_state",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.contact_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "contact_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.referral_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "referral_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.notification_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "notification_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.count_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "count_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.completion_attempts",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.completion_last_attempt_at",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_last_attempt_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "columns",
  "key": "partner_introductions.completion_error_code",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_error_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_applications.partner_applications_open_mailbox_uidx",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_open_mailbox_uidx",
   "d": "UNIQUE public.partner_applications USING btree (mailbox) WHERE (review_status = ANY (ARRAY[''pending_review''::text, ''needs_info''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_applications.partner_applications_review_idx",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_review_idx",
   "d": "public.partner_applications USING btree (review_status, created_at DESC, id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_applications.partner_applications_inbound_request_uidx",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_inbound_request_uidx",
   "d": "UNIQUE public.partner_applications USING btree (inbound_request_id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_applications.partner_applications_partner_uidx",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_partner_uidx",
   "d": "UNIQUE public.partner_applications USING btree (partner_id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_introductions.partner_introductions_partner_key_uidx",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_partner_key_uidx",
   "d": "UNIQUE public.partner_introductions USING btree (partner_id, idempotency_key)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_introductions.partner_introductions_partner_idx",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_partner_idx",
   "d": "public.partner_introductions USING btree (partner_id, created_at DESC, id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_introductions.partner_introductions_review_idx",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_review_idx",
   "d": "public.partner_introductions USING btree (review_state, created_at DESC) WHERE (review_state <> ''pending_review''::text)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_public_policy_versions.partner_public_policy_version_uidx",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_version_uidx",
   "d": "UNIQUE public.partner_public_policy_versions USING btree (policy_key, version)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "idx",
  "key": "partner_public_policy_versions.partner_public_policy_one_approved_uidx",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_one_approved_uidx",
   "d": "UNIQUE public.partner_public_policy_versions USING btree (policy_key) WHERE (status = ''approved''::text)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_path_chk",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_path_chk",
   "d": "CHECK ((path = ANY (ARRAY[''referral''::text, ''sales_agent''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_status_chk",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_status_chk",
   "d": "CHECK ((review_status = ANY (ARRAY[''pending_review''::text, ''needs_info''::text, ''accepted''::text, ''declined''::text, ''withdrawn''::text, ''superseded''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_mailbox_chk",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_mailbox_chk",
   "d": "CHECK ((mailbox = lower(mailbox)))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_marketing_chk",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_marketing_chk",
   "d": "CHECK ((marketing_opt_in = (marketing_disclosure_id IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_decision_chk",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_decision_chk",
   "d": "CHECK (((review_status = ANY (ARRAY[''pending_review''::text, ''needs_info''::text])) OR ((decided_by IS NOT NULL) AND (decided_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_pkey",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_inbound_request_id_fkey",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_inbound_request_id_fkey",
   "d": "FOREIGN KEY (inbound_request_id) REFERENCES inbound_requests(id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_applications.partner_applications_partner_id_fkey",
  "expected": {
   "t": "partner_applications",
   "n": "partner_applications_partner_id_fkey",
   "d": "FOREIGN KEY (partner_id) REFERENCES partners(id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_state_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_state_chk",
   "d": "CHECK ((review_state = ANY (ARRAY[''pending_review''::text, ''duplicate_review''::text, ''competing_referrer''::text, ''accepted''::text, ''declined''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_reach_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_reach_chk",
   "d": "CHECK (((contact_email IS NOT NULL) OR (contact_phone IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_pkey",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_partner_id_fkey",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_partner_id_fkey",
   "d": "FOREIGN KEY (partner_id) REFERENCES partners(id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_contact_id_fkey",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_referral_id_fkey",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_referral_id_fkey",
   "d": "FOREIGN KEY (referral_id) REFERENCES referrals(id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_public_policy_versions.partner_public_policy_key_chk",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_key_chk",
   "d": "CHECK ((policy_key = ''standard_referral''::text))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_public_policy_versions.partner_public_policy_share_chk",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_share_chk",
   "d": "CHECK (((share_percent >= 1) AND (share_percent <= 100)))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_public_policy_versions.partner_public_policy_status_chk",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_status_chk",
   "d": "CHECK ((status = ANY (ARRAY[''draft''::text, ''approved''::text, ''revoked''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_public_policy_versions.partner_public_policy_approval_chk",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_approval_chk",
   "d": "CHECK (((status <> ''approved''::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_public_policy_versions.partner_public_policy_revocation_chk",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_revocation_chk",
   "d": "CHECK (((status <> ''revoked''::text) OR ((revoked_by IS NOT NULL) AND (revoked_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_public_policy_versions.partner_public_policy_versions_pkey",
  "expected": {
   "t": "partner_public_policy_versions",
   "n": "partner_public_policy_versions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_completion_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_completion_chk",
   "d": "CHECK ((completion_state = ANY (ARRAY[''pending''::text, ''held''::text, ''complete''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0384_partner_applications_introductions_policy",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_decision_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_decision_chk",
   "d": "CHECK (((review_state <> ALL (ARRAY[''accepted''::text, ''declined''::text])) OR ((decided_by IS NOT NULL) AND (decided_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "tables",
  "key": "partner_review_events",
  "expected": {
   "t": "partner_review_events",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.subject_type",
  "expected": {
   "t": "partner_review_events",
   "n": "subject_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.subject_id",
  "expected": {
   "t": "partner_review_events",
   "n": "subject_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.event_type",
  "expected": {
   "t": "partner_review_events",
   "n": "event_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.from_status",
  "expected": {
   "t": "partner_review_events",
   "n": "from_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.to_status",
  "expected": {
   "t": "partner_review_events",
   "n": "to_status",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.from_revision",
  "expected": {
   "t": "partner_review_events",
   "n": "from_revision",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.to_revision",
  "expected": {
   "t": "partner_review_events",
   "n": "to_revision",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.actor_id",
  "expected": {
   "t": "partner_review_events",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.note",
  "expected": {
   "t": "partner_review_events",
   "n": "note",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.id",
  "expected": {
   "t": "partner_review_events",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.details",
  "expected": {
   "t": "partner_review_events",
   "n": "details",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_review_events.created_at",
  "expected": {
   "t": "partner_review_events",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.revision",
  "expected": {
   "t": "partner_introductions",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.decided_by",
  "expected": {
   "t": "partner_introductions",
   "n": "decided_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.decided_at",
  "expected": {
   "t": "partner_introductions",
   "n": "decided_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.decision_note",
  "expected": {
   "t": "partner_introductions",
   "n": "decision_note",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.completion_state",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.contact_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "contact_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.referral_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "referral_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.notification_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "notification_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.count_checkpoint_at",
  "expected": {
   "t": "partner_introductions",
   "n": "count_checkpoint_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.completion_attempts",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.completion_last_attempt_at",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_last_attempt_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "columns",
  "key": "partner_introductions.completion_error_code",
  "expected": {
   "t": "partner_introductions",
   "n": "completion_error_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "idx",
  "key": "partner_review_events.partner_review_events_subject_idx",
  "expected": {
   "t": "partner_review_events",
   "n": "partner_review_events_subject_idx",
   "d": "public.partner_review_events USING btree (subject_type, subject_id, created_at, id)",
   "ok": true
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "idx",
  "key": "partner_introductions.partner_introductions_completion_idx",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_completion_idx",
   "d": "public.partner_introductions USING btree (completion_last_attempt_at NULLS FIRST, created_at) WHERE (completion_state <> ''complete''::text)",
   "ok": true
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "cons",
  "key": "partner_review_events.partner_review_events_subject_chk",
  "expected": {
   "t": "partner_review_events",
   "n": "partner_review_events_subject_chk",
   "d": "CHECK ((subject_type = ANY (ARRAY[''application''::text, ''introduction''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "cons",
  "key": "partner_review_events.partner_review_events_pkey",
  "expected": {
   "t": "partner_review_events",
   "n": "partner_review_events_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_completion_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_completion_chk",
   "d": "CHECK ((completion_state = ANY (ARRAY[''pending''::text, ''held''::text, ''complete''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0385_partner_review_decisions_and_introduction_completion",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_decision_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_decision_chk",
   "d": "CHECK (((review_state <> ALL (ARRAY[''accepted''::text, ''declined''::text])) OR ((decided_by IS NOT NULL) AND (decided_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0386_partner_introduction_checks_validated",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_completion_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_completion_chk",
   "d": "CHECK ((completion_state = ANY (ARRAY[''pending''::text, ''held''::text, ''complete''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0386_partner_introduction_checks_validated",
  "kind": "cons",
  "key": "partner_introductions.partner_introductions_decision_chk",
  "expected": {
   "t": "partner_introductions",
   "n": "partner_introductions_decision_chk",
   "d": "CHECK (((review_state <> ALL (ARRAY[''accepted''::text, ''declined''::text])) OR ((decided_by IS NOT NULL) AND (decided_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_receipt_exposures",
  "expected": {
   "t": "cro07_receipt_exposures",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_subject_assignments",
  "expected": {
   "t": "cro07_subject_assignments",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_verified_outcomes",
  "expected": {
   "t": "cro07_verified_outcomes",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_evaluation_snapshots",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_experiment_commands",
  "expected": {
   "t": "cro07_experiment_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "conversion_journey_evidence",
  "expected": {
   "t": "conversion_journey_evidence",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "conversion_evidence_checkpoints",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_attempt_bindings",
  "expected": {
   "t": "cro07_attempt_bindings",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_attempt_envelopes",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_mailbox_receipts",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_reply_qualifications",
  "expected": {
   "t": "cro07_reply_qualifications",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_provider_receipts",
  "expected": {
   "t": "cro07_provider_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_feedback_coverage_observations",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "tables",
  "key": "cro07_sendgrid_event_observations",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiments.phase7_design",
  "expected": {
   "t": "cro07_experiments",
   "n": "phase7_design",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiments.revision",
  "expected": {
   "t": "cro07_experiments",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiments.collection_ends_at",
  "expected": {
   "t": "cro07_experiments",
   "n": "collection_ends_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiments.maturity_ends_at",
  "expected": {
   "t": "cro07_experiments",
   "n": "maturity_ends_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiments.evaluation_lease_token",
  "expected": {
   "t": "cro07_experiments",
   "n": "evaluation_lease_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiments.evaluation_lease_expires_at",
  "expected": {
   "t": "cro07_experiments",
   "n": "evaluation_lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_subject_assignments.experiment_id",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "experiment_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_subject_assignments.business_id",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_subject_assignments.arm",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "arm",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_subject_assignments.design_hash",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "design_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_subject_assignments.id",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_subject_assignments.created_at",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.assignment_id",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "assignment_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.outbound_log_id",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "outbound_log_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.provider_message_id",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "provider_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.rendered_hash",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "rendered_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.occurred_at",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.id",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_receipt_exposures.created_at",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.exposure_id",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "exposure_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.receipt_kind",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "receipt_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.receipt_id",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "receipt_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.kind",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.occurred_at",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.id",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_verified_outcomes.created_at",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.experiment_id",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "experiment_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.experiment_revision",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "experiment_revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.design_hash",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "design_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.horizon",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "horizon",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.snapshot",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.id",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_evaluation_snapshots.created_at",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiment_commands.actor_id",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiment_commands.command_id",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiment_commands.experiment_id",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "experiment_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiment_commands.payload_hash",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiment_commands.result",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_experiment_commands.created_at",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.source_type",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "source_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.source_id",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.source_version",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "source_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.stage",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "stage",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.business_id",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "business_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.contact_id",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.deal_id",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "deal_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.journey_key",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "journey_key",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.occurred_at",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.record_class",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "record_class",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.id",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.ingested_at",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "ingested_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_journey_evidence.dimensions",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "dimensions",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_evidence_checkpoints.source_type",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "source_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_evidence_checkpoints.cursor_value",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "cursor_value",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_evidence_checkpoints.observed_at",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "observed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_evidence_checkpoints.status",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "conversion_evidence_checkpoints.reason",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_bindings.outbound_log_id",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "outbound_log_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_bindings.assignment_id",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "assignment_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_bindings.rendered_hash",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "rendered_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_bindings.created_at",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_envelopes.outbound_log_id",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "outbound_log_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_envelopes.envelope_hash",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "envelope_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_envelopes.sender_account",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "sender_account",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_envelopes.reply_account",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "reply_account",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_attempt_envelopes.created_at",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.account_hash",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "account_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.provider_message_id",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "provider_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.exposure_id",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "exposure_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.kind",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.reason",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.occurred_at",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.evidence_hash",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "evidence_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.id",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_mailbox_receipts.created_at",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.receipt_id",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "receipt_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.classification",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "classification",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.reason",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.actor_id",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.command_id",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.id",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_reply_qualifications.created_at",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.source",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.provider_event_id",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "provider_event_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.account_hash",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "account_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.exposure_id",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "exposure_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.contact_id",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.event_type",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "event_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.occurred_at",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.payload_hash",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.reason",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.id",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_provider_receipts.created_at",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.phase7_generation",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "phase7_generation",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "gmail_mailbox_reader_state.phase7_history_complete",
  "expected": {
   "t": "gmail_mailbox_reader_state",
   "n": "phase7_history_complete",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.sender_account",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "sender_account",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.reply_account",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "reply_account",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.identity_hash",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "identity_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.healthy",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "healthy",
   "typ": "boolean",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.reason",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.proof",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "proof",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.id",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "0917fc40a3346a892e09b0fa9c23110a"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_feedback_coverage_observations.observed_at",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "observed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.provider_event_id",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "provider_event_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.sender_account",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "sender_account",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.provider_message_id",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "provider_message_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.sendgrid_message_id",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "sendgrid_message_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.recipient",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "recipient",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.event_type",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "event_type",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.occurred_at",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.payload_hash",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.reason",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.id",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "5e77c2bc25cec4a7ec5e333236153c94"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "columns",
  "key": "cro07_sendgrid_event_observations.created_at",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "cro07_receipt_exposures.cro07_exposures_assignment_idx",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "cro07_exposures_assignment_idx",
   "d": "public.cro07_receipt_exposures USING btree (assignment_id, occurred_at)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "conversion_journey_evidence.conversion_evidence_cohort_idx",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_evidence_cohort_idx",
   "d": "public.conversion_journey_evidence USING btree (stage, occurred_at, journey_key) WHERE (record_class = ''production''::text)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "conversion_journey_evidence.conversion_evidence_journey_idx",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_evidence_journey_idx",
   "d": "public.conversion_journey_evidence USING btree (journey_key, occurred_at)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "cro07_experiments.cro07_one_collecting_step",
  "expected": {
   "t": "cro07_experiments",
   "n": "cro07_one_collecting_step",
   "d": "UNIQUE public.cro07_experiments USING btree (((phase7_design ->> ''stepId''::text))) WHERE ((state = ''collecting''::text) AND (phase7_design IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "cro07_feedback_coverage_observations.cro07_feedback_coverage_window_idx",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "cro07_feedback_coverage_window_idx",
   "d": "public.cro07_feedback_coverage_observations USING btree (sender_account, reply_account, observed_at, id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "cro07_sendgrid_event_observations.cro07_sendgrid_smtp_link_idx",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "cro07_sendgrid_smtp_link_idx",
   "d": "public.cro07_sendgrid_event_observations USING btree (sender_account, provider_message_id, recipient)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "idx",
  "key": "cro07_sendgrid_event_observations.cro07_sendgrid_message_link_idx",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "cro07_sendgrid_message_link_idx",
   "d": "public.cro07_sendgrid_event_observations USING btree (sender_account, sendgrid_message_id, recipient)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_source_version_check",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_source_version_check",
   "d": "CHECK ((source_version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_mailbox_receipts.cro07_mailbox_receipts_kind_check",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "cro07_mailbox_receipts_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''reply''::text, ''automated''::text, ''unknown''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_mailbox_receipts.cro07_mailbox_receipts_pkey",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "cro07_mailbox_receipts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_mailbox_receipts.cro07_mailbox_receipts_account_hash_provider_message_id_key",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "cro07_mailbox_receipts_account_hash_provider_message_id_key",
   "d": "UNIQUE (account_hash, provider_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_mailbox_receipts.cro07_mailbox_receipts_exposure_id_fkey",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "cro07_mailbox_receipts_exposure_id_fkey",
   "d": "FOREIGN KEY (exposure_id) REFERENCES cro07_receipt_exposures(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_reply_qualifications.cro07_reply_qualifications_classification_check",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "cro07_reply_qualifications_classification_check",
   "d": "CHECK ((classification = ANY (ARRAY[''qualified''::text, ''not_qualified''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_reply_qualifications.cro07_reply_qualifications_pkey",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "cro07_reply_qualifications_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_reply_qualifications.cro07_reply_qualifications_receipt_id_key",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "cro07_reply_qualifications_receipt_id_key",
   "d": "UNIQUE (receipt_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_reply_qualifications.cro07_reply_qualifications_receipt_id_fkey",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "cro07_reply_qualifications_receipt_id_fkey",
   "d": "FOREIGN KEY (receipt_id) REFERENCES cro07_mailbox_receipts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_subject_assignments.cro07_subject_assignments_arm_check",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "cro07_subject_assignments_arm_check",
   "d": "CHECK ((arm = ANY (ARRAY[''A''::text, ''B''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_subject_assignments.cro07_subject_assignments_design_hash_check",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "cro07_subject_assignments_design_hash_check",
   "d": "CHECK ((design_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_subject_assignments.cro07_subject_assignments_pkey",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "cro07_subject_assignments_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_subject_assignments.cro07_subject_assignments_experiment_id_business_id_key",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "cro07_subject_assignments_experiment_id_business_id_key",
   "d": "UNIQUE (experiment_id, business_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_subject_assignments.cro07_subject_assignments_experiment_id_fkey",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "cro07_subject_assignments_experiment_id_fkey",
   "d": "FOREIGN KEY (experiment_id) REFERENCES cro07_experiments(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_subject_assignments.cro07_subject_assignments_business_id_fkey",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "cro07_subject_assignments_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_receipt_exposures.cro07_receipt_exposures_rendered_hash_check",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "cro07_receipt_exposures_rendered_hash_check",
   "d": "CHECK ((rendered_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_receipt_exposures.cro07_receipt_exposures_pkey",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "cro07_receipt_exposures_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_receipt_exposures.cro07_receipt_exposures_outbound_log_id_key",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "cro07_receipt_exposures_outbound_log_id_key",
   "d": "UNIQUE (outbound_log_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_receipt_exposures.cro07_receipt_exposures_assignment_id_provider_message_id_key",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "cro07_receipt_exposures_assignment_id_provider_message_id_key",
   "d": "UNIQUE (assignment_id, provider_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_receipt_exposures.cro07_receipt_exposures_assignment_id_fkey",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "cro07_receipt_exposures_assignment_id_fkey",
   "d": "FOREIGN KEY (assignment_id) REFERENCES cro07_subject_assignments(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_verified_outcomes.cro07_verified_outcomes_kind_check",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "cro07_verified_outcomes_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''qualified_reply''::text, ''reply''::text, ''open''::text, ''click''::text, ''hard_bounce''::text, ''complaint''::text, ''opt_out''::text, ''unknown''::text, ''automated''::text, ''ambiguous''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_verified_outcomes.cro07_verified_outcomes_pkey",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "cro07_verified_outcomes_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_verified_outcomes.cro07_verified_outcomes_receipt_kind_receipt_id_kind_key",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "cro07_verified_outcomes_receipt_kind_receipt_id_kind_key",
   "d": "UNIQUE (receipt_kind, receipt_id, kind)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_verified_outcomes.cro07_verified_outcomes_exposure_id_fkey",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "cro07_verified_outcomes_exposure_id_fkey",
   "d": "FOREIGN KEY (exposure_id) REFERENCES cro07_receipt_exposures(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_evaluation_snapshots.cro07_evaluation_snapshots_pkey",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "cro07_evaluation_snapshots_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_evaluation_snapshots.cro07_evaluation_snapshots_experiment_id_design_hash_horizo_key",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "cro07_evaluation_snapshots_experiment_id_design_hash_horizo_key",
   "d": "UNIQUE (experiment_id, design_hash, horizon)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_evaluation_snapshots.cro07_evaluation_snapshots_experiment_id_fkey",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "cro07_evaluation_snapshots_experiment_id_fkey",
   "d": "FOREIGN KEY (experiment_id) REFERENCES cro07_experiments(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_experiment_commands.cro07_experiment_commands_pkey",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "cro07_experiment_commands_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_experiment_commands.cro07_experiment_commands_experiment_id_fkey",
  "expected": {
   "t": "cro07_experiment_commands",
   "n": "cro07_experiment_commands_experiment_id_fkey",
   "d": "FOREIGN KEY (experiment_id) REFERENCES cro07_experiments(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_stage_check",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_stage_check",
   "d": "CHECK ((stage = ANY (ARRAY[''lead''::text, ''engaged''::text, ''statement_requested''::text, ''statement_received''::text, ''proposal_sent''::text, ''application''::text, ''closed_won''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_record_class_check",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_record_class_check",
   "d": "CHECK ((record_class = ANY (ARRAY[''production''::text, ''test''::text, ''unknown''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_pkey",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_occurrence_key",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_occurrence_key",
   "d": "UNIQUE (source_type, source_id, source_version, stage)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_business_id_fkey",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_contact_id_fkey",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_journey_evidence.conversion_journey_evidence_deal_id_fkey",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "conversion_journey_evidence_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_evidence_checkpoints.conversion_evidence_checkpoints_status_check",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "conversion_evidence_checkpoints_status_check",
   "d": "CHECK ((status = ANY (ARRAY[''unavailable''::text, ''partial''::text, ''complete''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "conversion_evidence_checkpoints.conversion_evidence_checkpoints_pkey",
  "expected": {
   "t": "conversion_evidence_checkpoints",
   "n": "conversion_evidence_checkpoints_pkey",
   "d": "PRIMARY KEY (source_type)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_attempt_bindings.cro07_attempt_bindings_rendered_hash_check",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "cro07_attempt_bindings_rendered_hash_check",
   "d": "CHECK ((rendered_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_attempt_bindings.cro07_attempt_bindings_pkey",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "cro07_attempt_bindings_pkey",
   "d": "PRIMARY KEY (outbound_log_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_attempt_bindings.cro07_attempt_bindings_assignment_id_fkey",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "cro07_attempt_bindings_assignment_id_fkey",
   "d": "FOREIGN KEY (assignment_id) REFERENCES cro07_subject_assignments(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_attempt_envelopes.cro07_attempt_envelopes_envelope_hash_check",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "cro07_attempt_envelopes_envelope_hash_check",
   "d": "CHECK ((envelope_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_attempt_envelopes.cro07_attempt_envelopes_pkey",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "cro07_attempt_envelopes_pkey",
   "d": "PRIMARY KEY (outbound_log_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_attempt_envelopes.cro07_attempt_envelopes_outbound_log_id_fkey",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "cro07_attempt_envelopes_outbound_log_id_fkey",
   "d": "FOREIGN KEY (outbound_log_id) REFERENCES cro07_attempt_bindings(outbound_log_id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_provider_receipts.cro07_provider_receipts_event_type_check",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "cro07_provider_receipts_event_type_check",
   "d": "CHECK ((event_type = ANY (ARRAY[''delivered''::text, ''hard_bounce''::text, ''complaint''::text, ''explicit_unsubscribe''::text, ''open''::text, ''click''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_provider_receipts.cro07_provider_receipts_pkey",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "cro07_provider_receipts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_provider_receipts.cro07_provider_receipts_source_provider_event_id_key",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "cro07_provider_receipts_source_provider_event_id_key",
   "d": "UNIQUE (source, provider_event_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_provider_receipts.cro07_provider_receipts_exposure_id_fkey",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "cro07_provider_receipts_exposure_id_fkey",
   "d": "FOREIGN KEY (exposure_id) REFERENCES cro07_receipt_exposures(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_provider_receipts.cro07_provider_receipts_contact_id_fkey",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "cro07_provider_receipts_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_feedback_coverage_observations.cro07_feedback_coverage_identity_check",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "cro07_feedback_coverage_identity_check",
   "d": "CHECK ((identity_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_feedback_coverage_observations.cro07_feedback_coverage_observations_pkey",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "cro07_feedback_coverage_observations_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_sendgrid_event_observations.cro07_sendgrid_event_hash_check",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "cro07_sendgrid_event_hash_check",
   "d": "CHECK ((payload_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_sendgrid_event_observations.cro07_sendgrid_event_observations_pkey",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "cro07_sendgrid_event_observations_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "cons",
  "key": "cro07_sendgrid_event_observations.cro07_sendgrid_event_observations_provider_event_id_key",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "cro07_sendgrid_event_observations_provider_event_id_key",
   "d": "UNIQUE (provider_event_id)",
   "ok": true
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "func",
  "key": "phase7_append_only().phase7_append_only",
  "expected": {
   "n": "phase7_append_only",
   "t": "phase7_append_only()",
   "d": "f696ab24b813f4725f6763b6d6f7b16c"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "func",
  "key": "phase7_experiment_design_immutable().phase7_experiment_design_immutable",
  "expected": {
   "n": "phase7_experiment_design_immutable",
   "t": "phase7_experiment_design_immutable()",
   "d": "b490f2c0e3702095339957396688f240"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "func",
  "key": "phase7_emit_conversion(text,text,text,integer,integer,timestamp with time zone,jsonb).phase7_emit_conversion",
  "expected": {
   "n": "phase7_emit_conversion",
   "t": "phase7_emit_conversion(text,text,text,integer,integer,timestamp with time zone,jsonb)",
   "d": "6e9c2fa77fb88352207e28f4aad4365d"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "func",
  "key": "phase7_milestone_trigger().phase7_milestone_trigger",
  "expected": {
   "n": "phase7_milestone_trigger",
   "t": "phase7_milestone_trigger()",
   "d": "8beec4c5f86d39edaca54e36a6ed400d"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_subject_assignments.phase7_append_only",
  "expected": {
   "t": "cro07_subject_assignments",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_subject_assignments FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_receipt_exposures.phase7_append_only",
  "expected": {
   "t": "cro07_receipt_exposures",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_receipt_exposures FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_verified_outcomes.phase7_append_only",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_verified_outcomes FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_evaluation_snapshots.phase7_append_only",
  "expected": {
   "t": "cro07_evaluation_snapshots",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_evaluation_snapshots FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "conversion_journey_evidence.phase7_append_only",
  "expected": {
   "t": "conversion_journey_evidence",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.conversion_journey_evidence FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_experiments.phase7_frozen_design",
  "expected": {
   "t": "cro07_experiments",
   "n": "phase7_frozen_design",
   "d": "CREATE TRIGGER phase7_frozen_design BEFORE UPDATE ON public.cro07_experiments FOR EACH ROW EXECUTE FUNCTION phase7_experiment_design_immutable()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_attempt_bindings.phase7_attempt_immutable",
  "expected": {
   "t": "cro07_attempt_bindings",
   "n": "phase7_attempt_immutable",
   "d": "CREATE TRIGGER phase7_attempt_immutable BEFORE DELETE OR UPDATE ON public.cro07_attempt_bindings FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_attempt_envelopes.phase7_append_only",
  "expected": {
   "t": "cro07_attempt_envelopes",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_attempt_envelopes FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_mailbox_receipts.phase7_append_only",
  "expected": {
   "t": "cro07_mailbox_receipts",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_mailbox_receipts FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_reply_qualifications.phase7_append_only",
  "expected": {
   "t": "cro07_reply_qualifications",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_reply_qualifications FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_provider_receipts.phase7_append_only",
  "expected": {
   "t": "cro07_provider_receipts",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_provider_receipts FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_feedback_coverage_observations.phase7_append_only",
  "expected": {
   "t": "cro07_feedback_coverage_observations",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_feedback_coverage_observations FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "cro07_sendgrid_event_observations.phase7_append_only",
  "expected": {
   "t": "cro07_sendgrid_event_observations",
   "n": "phase7_append_only",
   "d": "CREATE TRIGGER phase7_append_only BEFORE DELETE OR UPDATE ON public.cro07_sendgrid_event_observations FOR EACH ROW EXECUTE FUNCTION phase7_append_only()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "inbound_requests.phase7_source_evidence",
  "expected": {
   "t": "inbound_requests",
   "n": "phase7_source_evidence",
   "d": "CREATE TRIGGER phase7_source_evidence AFTER INSERT OR UPDATE ON public.inbound_requests FOR EACH ROW EXECUTE FUNCTION phase7_milestone_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "statement_requests.phase7_source_evidence",
  "expected": {
   "t": "statement_requests",
   "n": "phase7_source_evidence",
   "d": "CREATE TRIGGER phase7_source_evidence AFTER INSERT OR UPDATE ON public.statement_requests FOR EACH ROW EXECUTE FUNCTION phase7_milestone_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "statement_upload_commands.phase7_source_evidence",
  "expected": {
   "t": "statement_upload_commands",
   "n": "phase7_source_evidence",
   "d": "CREATE TRIGGER phase7_source_evidence AFTER INSERT OR UPDATE ON public.statement_upload_commands FOR EACH ROW EXECUTE FUNCTION phase7_milestone_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "merchant_applications.phase7_source_evidence",
  "expected": {
   "t": "merchant_applications",
   "n": "phase7_source_evidence",
   "d": "CREATE TRIGGER phase7_source_evidence AFTER INSERT OR UPDATE ON public.merchant_applications FOR EACH ROW EXECUTE FUNCTION phase7_milestone_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0387_phase7_conversion_integrity",
  "kind": "trig",
  "key": "deals.phase7_source_evidence",
  "expected": {
   "t": "deals",
   "n": "phase7_source_evidence",
   "d": "CREATE TRIGGER phase7_source_evidence AFTER INSERT OR UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION phase7_milestone_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "tables",
  "key": "discovery_definitions",
  "expected": {
   "t": "discovery_definitions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "tables",
  "key": "discovery_lane",
  "expected": {
   "t": "discovery_lane",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "tables",
  "key": "discovery_schedules",
  "expected": {
   "t": "discovery_schedules",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "tables",
  "key": "discovery_artifacts",
  "expected": {
   "t": "discovery_artifacts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "tables",
  "key": "discovery_runs",
  "expected": {
   "t": "discovery_runs",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "tables",
  "key": "discovery_coverage",
  "expected": {
   "t": "discovery_coverage",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.worker_heartbeat_at",
  "expected": {
   "t": "discovery_schedules",
   "n": "worker_heartbeat_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.last_error",
  "expected": {
   "t": "discovery_schedules",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.updated_by",
  "expected": {
   "t": "discovery_schedules",
   "n": "updated_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.id",
  "expected": {
   "t": "discovery_schedules",
   "n": "id",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.enabled",
  "expected": {
   "t": "discovery_schedules",
   "n": "enabled",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.daily_dispatch_count",
  "expected": {
   "t": "discovery_schedules",
   "n": "daily_dispatch_count",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.timezone",
  "expected": {
   "t": "discovery_schedules",
   "n": "timezone",
   "typ": "text",
   "nn": true,
   "def": "41543db09204ad1494425d3bdb383225"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.repeat_days",
  "expected": {
   "t": "discovery_schedules",
   "n": "repeat_days",
   "typ": "integer",
   "nn": true,
   "def": "34173cb38f07f89ddbebc2ac9128303f"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.updated_at",
  "expected": {
   "t": "discovery_schedules",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.program_id",
  "expected": {
   "t": "discovery_definitions",
   "n": "program_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.program_pin",
  "expected": {
   "t": "discovery_definitions",
   "n": "program_pin",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.vertical",
  "expected": {
   "t": "discovery_definitions",
   "n": "vertical",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.county_fips",
  "expected": {
   "t": "discovery_definitions",
   "n": "county_fips",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.area_type",
  "expected": {
   "t": "discovery_definitions",
   "n": "area_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.area_key",
  "expected": {
   "t": "discovery_definitions",
   "n": "area_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.query",
  "expected": {
   "t": "discovery_definitions",
   "n": "query",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.last_attempt_at",
  "expected": {
   "t": "discovery_definitions",
   "n": "last_attempt_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.last_retrieved_at",
  "expected": {
   "t": "discovery_definitions",
   "n": "last_retrieved_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.last_imported_at",
  "expected": {
   "t": "discovery_definitions",
   "n": "last_imported_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.id",
  "expected": {
   "t": "discovery_definitions",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.revision",
  "expected": {
   "t": "discovery_definitions",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.language",
  "expected": {
   "t": "discovery_definitions",
   "n": "language",
   "typ": "text",
   "nn": true,
   "def": "7dd17df245e1a451687e98bba2f62d23"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.region",
  "expected": {
   "t": "discovery_definitions",
   "n": "region",
   "typ": "text",
   "nn": true,
   "def": "356ce59eef6b2dd98046241ce49f7795"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.result_limit",
  "expected": {
   "t": "discovery_definitions",
   "n": "result_limit",
   "typ": "integer",
   "nn": true,
   "def": "f899139df5e1059396431415e770c6dd"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.endpoint_version",
  "expected": {
   "t": "discovery_definitions",
   "n": "endpoint_version",
   "typ": "text",
   "nn": true,
   "def": "3aaaa5e0198822d504cab1945de3a115"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.enabled",
  "expected": {
   "t": "discovery_definitions",
   "n": "enabled",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.next_due_at",
  "expected": {
   "t": "discovery_definitions",
   "n": "next_due_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.failure_count",
  "expected": {
   "t": "discovery_definitions",
   "n": "failure_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.created_at",
  "expected": {
   "t": "discovery_definitions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_definitions.updated_at",
  "expected": {
   "t": "discovery_definitions",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.definition_id",
  "expected": {
   "t": "discovery_runs",
   "n": "definition_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.occurrence_key",
  "expected": {
   "t": "discovery_runs",
   "n": "occurrence_key",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.mode",
  "expected": {
   "t": "discovery_runs",
   "n": "mode",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.snapshot",
  "expected": {
   "t": "discovery_runs",
   "n": "snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.actor_id",
  "expected": {
   "t": "discovery_runs",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.operation_id",
  "expected": {
   "t": "discovery_runs",
   "n": "operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.provider_task_id",
  "expected": {
   "t": "discovery_runs",
   "n": "provider_task_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.submitted_at",
  "expected": {
   "t": "discovery_runs",
   "n": "submitted_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.last_pending_at",
  "expected": {
   "t": "discovery_runs",
   "n": "last_pending_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.results_expires_at",
  "expected": {
   "t": "discovery_runs",
   "n": "results_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.next_poll_at",
  "expected": {
   "t": "discovery_runs",
   "n": "next_poll_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.import_execution_id",
  "expected": {
   "t": "discovery_runs",
   "n": "import_execution_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.preview",
  "expected": {
   "t": "discovery_runs",
   "n": "preview",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.totals",
  "expected": {
   "t": "discovery_runs",
   "n": "totals",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.last_error",
  "expected": {
   "t": "discovery_runs",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.completed_at",
  "expected": {
   "t": "discovery_runs",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.id",
  "expected": {
   "t": "discovery_runs",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.state",
  "expected": {
   "t": "discovery_runs",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "7c86ea6e5094355ad44b6867fa51b433"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.import_requested",
  "expected": {
   "t": "discovery_runs",
   "n": "import_requested",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.saturated",
  "expected": {
   "t": "discovery_runs",
   "n": "saturated",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.created_at",
  "expected": {
   "t": "discovery_runs",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.updated_at",
  "expected": {
   "t": "discovery_runs",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.run_id",
  "expected": {
   "t": "discovery_artifacts",
   "n": "run_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.content_hash",
  "expected": {
   "t": "discovery_artifacts",
   "n": "content_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.rows",
  "expected": {
   "t": "discovery_artifacts",
   "n": "rows",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.raw_count",
  "expected": {
   "t": "discovery_artifacts",
   "n": "raw_count",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.mapper_version",
  "expected": {
   "t": "discovery_artifacts",
   "n": "mapper_version",
   "typ": "text",
   "nn": true,
   "def": "1929ff25b4cfdbfeea99f25d13e7b194"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.matching_policy",
  "expected": {
   "t": "discovery_artifacts",
   "n": "matching_policy",
   "typ": "text",
   "nn": true,
   "def": "eb3e1b99fa666d009960b81108ed6fe3"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_artifacts.retained_at",
  "expected": {
   "t": "discovery_artifacts",
   "n": "retained_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_lane.run_id",
  "expected": {
   "t": "discovery_lane",
   "n": "run_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_lane.token",
  "expected": {
   "t": "discovery_lane",
   "n": "token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_lane.acquired_at",
  "expected": {
   "t": "discovery_lane",
   "n": "acquired_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_lane.id",
  "expected": {
   "t": "discovery_lane",
   "n": "id",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_lane.updated_at",
  "expected": {
   "t": "discovery_lane",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.definition_id",
  "expected": {
   "t": "discovery_coverage",
   "n": "definition_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.definition_revision",
  "expected": {
   "t": "discovery_coverage",
   "n": "definition_revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.area_type",
  "expected": {
   "t": "discovery_coverage",
   "n": "area_type",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.area_key",
  "expected": {
   "t": "discovery_coverage",
   "n": "area_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.covered_through",
  "expected": {
   "t": "discovery_coverage",
   "n": "covered_through",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.actor_id",
  "expected": {
   "t": "discovery_coverage",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.reference",
  "expected": {
   "t": "discovery_coverage",
   "n": "reference",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.id",
  "expected": {
   "t": "discovery_coverage",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_coverage.created_at",
  "expected": {
   "t": "discovery_coverage",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_schedules.monthly_budget_micros",
  "expected": {
   "t": "discovery_schedules",
   "n": "monthly_budget_micros",
   "typ": "integer",
   "nn": true,
   "def": "8bf95db53b52762745b2190b9b211b17"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.budget_reserved_micros",
  "expected": {
   "t": "discovery_runs",
   "n": "budget_reserved_micros",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "columns",
  "key": "discovery_runs.budget_month",
  "expected": {
   "t": "discovery_runs",
   "n": "budget_month",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "discovery_runs.discovery_runs_active_definition_uidx",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_active_definition_uidx",
   "d": "UNIQUE public.discovery_runs USING btree (definition_id) WHERE (state = ANY (ARRAY[''queued''::text, ''dispatching''::text, ''pending''::text, ''submission_unknown''::text, ''results_retained''::text, ''importing''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "discovery_runs.discovery_runs_recovery_idx",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_recovery_idx",
   "d": "public.discovery_runs USING btree (state, next_poll_at, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "discovery_definitions.discovery_definitions_due_idx",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_due_idx",
   "d": "public.discovery_definitions USING btree (next_due_at, id) WHERE enabled",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "discovery_definitions.discovery_definitions_scope_uidx",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_scope_uidx",
   "d": "UNIQUE public.discovery_definitions USING btree (program_id, program_pin, vertical, county_fips, area_type, area_key, query)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "discovery_runs.discovery_runs_definition_history_idx",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_definition_history_idx",
   "d": "public.discovery_runs USING btree (definition_id, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "discovery_coverage.discovery_coverage_exact_area_idx",
  "expected": {
   "t": "discovery_coverage",
   "n": "discovery_coverage_exact_area_idx",
   "d": "public.discovery_coverage USING btree (definition_id, definition_revision, area_type, area_key, covered_through)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "idx",
  "key": "provider_operations.provider_operations_scheduled_discovery_subject_idx",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_scheduled_discovery_subject_idx",
   "d": "public.provider_operations USING btree (target_fingerprint, created_at) WHERE (operation_type = ''scheduled_discovery''::text)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_provider_task_id_check",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_provider_task_id_check",
   "d": "CHECK (((provider_task_id IS NULL) OR (provider_task_id ~ ''^[A-Za-z0-9_-]{1,160}$''::text)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_pkey",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_occurrence_key_key",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_occurrence_key_key",
   "d": "UNIQUE (occurrence_key)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_operation_id_key",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_operation_id_key",
   "d": "UNIQUE (operation_id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_provider_task_id_key",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_provider_task_id_key",
   "d": "UNIQUE (provider_task_id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_import_execution_id_key",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_import_execution_id_key",
   "d": "UNIQUE (import_execution_id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_definition_id_fkey",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_definition_id_fkey",
   "d": "FOREIGN KEY (definition_id) REFERENCES discovery_definitions(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_operation_id_fkey",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_operation_id_fkey",
   "d": "FOREIGN KEY (operation_id) REFERENCES provider_operations(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_import_execution_id_fkey",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_import_execution_id_fkey",
   "d": "FOREIGN KEY (import_execution_id) REFERENCES import_executions(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_artifacts.discovery_artifacts_content_hash_check",
  "expected": {
   "t": "discovery_artifacts",
   "n": "discovery_artifacts_content_hash_check",
   "d": "CHECK ((content_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_daily_dispatch_count_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_daily_dispatch_count_check",
   "d": "CHECK (((daily_dispatch_count >= 1) AND (daily_dispatch_count <= 1000)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_repeat_days_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_repeat_days_check",
   "d": "CHECK (((repeat_days >= 1) AND (repeat_days <= 365)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_pkey",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_revision_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_revision_check",
   "d": "CHECK ((revision > 0))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_area_type_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_area_type_check",
   "d": "CHECK ((area_type = ANY (ARRAY[''county''::text, ''city''::text, ''zip''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_query_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_query_check",
   "d": "CHECK (((length(query) >= 1) AND (length(query) <= 500)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_language_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_language_check",
   "d": "CHECK ((language = ''en''::text))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_region_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_region_check",
   "d": "CHECK ((region = ''US''::text))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_result_limit_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_result_limit_check",
   "d": "CHECK (((result_limit >= 1) AND (result_limit <= 100)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_endpoint_version_check",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_endpoint_version_check",
   "d": "CHECK ((endpoint_version = ''google-maps-v2''::text))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_pkey",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_definitions.discovery_definitions_program_id_fkey",
  "expected": {
   "t": "discovery_definitions",
   "n": "discovery_definitions_program_id_fkey",
   "d": "FOREIGN KEY (program_id) REFERENCES sfp_programs(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_mode_check",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_mode_check",
   "d": "CHECK ((mode = ANY (ARRAY[''preview''::text, ''scheduled''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_state_check",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''queued''::text, ''dispatching''::text, ''pending''::text, ''submission_unknown''::text, ''results_retained''::text, ''preview_ready''::text, ''importing''::text, ''completed''::text, ''failed''::text, ''expired''::text, ''cancelled''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_artifacts.discovery_artifacts_rows_check",
  "expected": {
   "t": "discovery_artifacts",
   "n": "discovery_artifacts_rows_check",
   "d": "CHECK (((jsonb_typeof(rows) = ''array''::text) AND (jsonb_array_length(rows) <= 100)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_artifacts.discovery_artifacts_raw_count_check",
  "expected": {
   "t": "discovery_artifacts",
   "n": "discovery_artifacts_raw_count_check",
   "d": "CHECK (((raw_count >= 0) AND (raw_count <= 100)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_artifacts.discovery_artifacts_pkey",
  "expected": {
   "t": "discovery_artifacts",
   "n": "discovery_artifacts_pkey",
   "d": "PRIMARY KEY (run_id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_artifacts.discovery_artifacts_run_id_fkey",
  "expected": {
   "t": "discovery_artifacts",
   "n": "discovery_artifacts_run_id_fkey",
   "d": "FOREIGN KEY (run_id) REFERENCES discovery_runs(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_check",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_check",
   "d": "CHECK (((run_id IS NULL) = (token IS NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_pkey",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_run_id_key",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_run_id_key",
   "d": "UNIQUE (run_id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_run_id_fkey",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_run_id_fkey",
   "d": "FOREIGN KEY (run_id) REFERENCES discovery_runs(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_coverage.discovery_coverage_definition_revision_check",
  "expected": {
   "t": "discovery_coverage",
   "n": "discovery_coverage_definition_revision_check",
   "d": "CHECK ((definition_revision > 0))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_coverage.discovery_coverage_pkey",
  "expected": {
   "t": "discovery_coverage",
   "n": "discovery_coverage_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_coverage.discovery_coverage_definition_id_fkey",
  "expected": {
   "t": "discovery_coverage",
   "n": "discovery_coverage_definition_id_fkey",
   "d": "FOREIGN KEY (definition_id) REFERENCES discovery_definitions(id)",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_id_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_id_check",
   "d": "CHECK ((id = true))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_id_check",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_id_check",
   "d": "CHECK ((id = true))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_monthly_budget_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_monthly_budget_check",
   "d": "CHECK (((monthly_budget_micros >= 0) AND (monthly_budget_micros <= 50000000)))",
   "ok": true
  }
 },
 {
  "tag": "0388_scheduled_outscraper_discovery",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_budget_check",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_budget_check",
   "d": "CHECK (((budget_reserved_micros >= 0) AND ((budget_reserved_micros = 0) OR (budget_month IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_daily_dispatch_count_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_daily_dispatch_count_check",
   "d": "CHECK (((daily_dispatch_count >= 1) AND (daily_dispatch_count <= 1000)))",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_repeat_days_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_repeat_days_check",
   "d": "CHECK (((repeat_days >= 1) AND (repeat_days <= 365)))",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_pkey",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_check",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_check",
   "d": "CHECK (((run_id IS NULL) = (token IS NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_pkey",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_run_id_key",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_run_id_key",
   "d": "UNIQUE (run_id)",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_run_id_fkey",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_run_id_fkey",
   "d": "FOREIGN KEY (run_id) REFERENCES discovery_runs(id)",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_id_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_id_check",
   "d": "CHECK ((id = true))",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_lane.discovery_lane_id_check",
  "expected": {
   "t": "discovery_lane",
   "n": "discovery_lane_id_check",
   "d": "CHECK ((id = true))",
   "ok": true
  }
 },
 {
  "tag": "0389_discovery_id_checks_publish_safe",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_monthly_budget_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_monthly_budget_check",
   "d": "CHECK (((monthly_budget_micros >= 0) AND (monthly_budget_micros <= 50000000)))",
   "ok": true
  }
 },
 {
  "tag": "0390_discovery_monthly_budget",
  "kind": "columns",
  "key": "discovery_schedules.monthly_budget_micros",
  "expected": {
   "t": "discovery_schedules",
   "n": "monthly_budget_micros",
   "typ": "integer",
   "nn": true,
   "def": "8bf95db53b52762745b2190b9b211b17"
  }
 },
 {
  "tag": "0390_discovery_monthly_budget",
  "kind": "columns",
  "key": "discovery_runs.budget_reserved_micros",
  "expected": {
   "t": "discovery_runs",
   "n": "budget_reserved_micros",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0390_discovery_monthly_budget",
  "kind": "columns",
  "key": "discovery_runs.budget_month",
  "expected": {
   "t": "discovery_runs",
   "n": "budget_month",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0390_discovery_monthly_budget",
  "kind": "idx",
  "key": "discovery_runs.discovery_runs_budget_month_idx",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_budget_month_idx",
   "d": "public.discovery_runs USING btree (budget_month) WHERE (budget_reserved_micros > 0)",
   "ok": true
  }
 },
 {
  "tag": "0390_discovery_monthly_budget",
  "kind": "cons",
  "key": "discovery_schedules.discovery_schedules_monthly_budget_check",
  "expected": {
   "t": "discovery_schedules",
   "n": "discovery_schedules_monthly_budget_check",
   "d": "CHECK (((monthly_budget_micros >= 0) AND (monthly_budget_micros <= 50000000)))",
   "ok": true
  }
 },
 {
  "tag": "0390_discovery_monthly_budget",
  "kind": "cons",
  "key": "discovery_runs.discovery_runs_budget_check",
  "expected": {
   "t": "discovery_runs",
   "n": "discovery_runs_budget_check",
   "d": "CHECK (((budget_reserved_micros >= 0) AND ((budget_reserved_micros = 0) OR (budget_month IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0391_contact_scoring_active_index",
  "kind": "idx",
  "key": "contact_lead_scoring_jobs.contact_lead_scoring_jobs_active_unique_idx",
  "expected": {
   "t": "contact_lead_scoring_jobs",
   "n": "contact_lead_scoring_jobs_active_unique_idx",
   "d": "UNIQUE public.contact_lead_scoring_jobs USING btree (contact_id) WHERE (status <> ALL (ARRAY[''completed''::text, ''contact_not_found''::text, ''failed_terminal''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "tables",
  "key": "outscraper_budget_policy",
  "expected": {
   "t": "outscraper_budget_policy",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "tables",
  "key": "outscraper_budget_windows",
  "expected": {
   "t": "outscraper_budget_windows",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "tables",
  "key": "outscraper_budget_requests",
  "expected": {
   "t": "outscraper_budget_requests",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.maps_quote_expires_at",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "maps_quote_expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "eea4af91d12e3ab894a44025c353417d"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.maps_quote_evidence",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "maps_quote_evidence",
   "typ": "text",
   "nn": true,
   "def": "e88a5c5fda0380e8cee6576a31d18c68"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.leads_price_micros",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "leads_price_micros",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.leads_price_unit",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "leads_price_unit",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.leads_quote_expires_at",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "leads_quote_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.leads_quote_evidence",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "leads_quote_evidence",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.updated_by",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "updated_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.id",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "id",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.limit_micros",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "limit_micros",
   "typ": "integer",
   "nn": true,
   "def": "8bf95db53b52762745b2190b9b211b17"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.revision",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.maps_price_micros",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "maps_price_micros",
   "typ": "integer",
   "nn": true,
   "def": "e93028bdc1aacdfb3687181f2031765d"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_policy.updated_at",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_windows.period",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "period",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_windows.legacy_micros",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "legacy_micros",
   "typ": "bigint",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_windows.unknown_operations",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "unknown_operations",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_windows.created_at",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_windows.updated_at",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.period",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "period",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.service",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "service",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.maximum_micros",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "maximum_micros",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.quantity",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "quantity",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.price_micros",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "price_micros",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.price_unit",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "price_unit",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.policy_revision",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "policy_revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.request_fingerprint",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "request_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.provider_operation_id",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "provider_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.cro03c_operation_id",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "cro03c_operation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.dispatched_at",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "dispatched_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.id",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.state",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "96b666e63f65c9aefc87f3cea8441f38"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "columns",
  "key": "outscraper_budget_requests.created_at",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "idx",
  "key": "outscraper_budget_requests.outscraper_budget_requests_period_idx",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_period_idx",
   "d": "public.outscraper_budget_requests USING btree (period, state)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "idx",
  "key": "outscraper_budget_requests.outscraper_budget_requests_provider_idx",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_provider_idx",
   "d": "public.outscraper_budget_requests USING btree (provider_operation_id)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "idx",
  "key": "outscraper_budget_requests.outscraper_budget_requests_cro03c_idx",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_cro03c_idx",
   "d": "public.outscraper_budget_requests USING btree (cro03c_operation_id)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "idx",
  "key": "provider_operations.provider_operations_outscraper_budget_idx",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_outscraper_budget_idx",
   "d": "public.provider_operations USING btree (created_at) WHERE (provider = ''outscraper''::text)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "idx",
  "key": "cro03c_stage_operations.cro03c_operations_outscraper_budget_idx",
  "expected": {
   "t": "cro03c_stage_operations",
   "n": "cro03c_operations_outscraper_budget_idx",
   "d": "public.cro03c_stage_operations USING btree (created_at) WHERE (provider = ''outscraper''::text)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_id_check",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_id_check",
   "d": "CHECK ((id = true))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_limit_micros_check",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_limit_micros_check",
   "d": "CHECK (((limit_micros >= 0) AND (limit_micros <= 50000000)))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_revision_check",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_revision_check",
   "d": "CHECK ((revision > 0))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_maps_price_micros_check",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_maps_price_micros_check",
   "d": "CHECK ((maps_price_micros >= 3000))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_leads_price_micros_check",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_leads_price_micros_check",
   "d": "CHECK ((leads_price_micros >= 3000))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_leads_price_unit_check",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_leads_price_unit_check",
   "d": "CHECK ((leads_price_unit = ANY (ARRAY[''domain''::text, ''contact''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_policy.outscraper_budget_policy_pkey",
  "expected": {
   "t": "outscraper_budget_policy",
   "n": "outscraper_budget_policy_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_windows.outscraper_budget_windows_period_check",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "outscraper_budget_windows_period_check",
   "d": "CHECK ((period ~ ''^[0-9]{4}-(0[1-9]|1[0-2])$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_windows.outscraper_budget_windows_legacy_micros_check",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "outscraper_budget_windows_legacy_micros_check",
   "d": "CHECK ((legacy_micros >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_windows.outscraper_budget_windows_unknown_operations_check",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "outscraper_budget_windows_unknown_operations_check",
   "d": "CHECK ((unknown_operations >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_windows.outscraper_budget_windows_pkey",
  "expected": {
   "t": "outscraper_budget_windows",
   "n": "outscraper_budget_windows_pkey",
   "d": "PRIMARY KEY (period)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_service_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_service_check",
   "d": "CHECK ((service = ANY (ARRAY[''maps''::text, ''leads''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_state_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''reserved''::text, ''dispatched''::text, ''not_dispatched''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_maximum_micros_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_maximum_micros_check",
   "d": "CHECK (((maximum_micros >= 1) AND (maximum_micros <= 50000000)))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_quantity_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_quantity_check",
   "d": "CHECK (((quantity >= 1) AND (quantity <= 100)))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_price_micros_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_price_micros_check",
   "d": "CHECK ((price_micros >= 3000))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_price_unit_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_price_unit_check",
   "d": "CHECK ((price_unit = ANY (ARRAY[''result''::text, ''domain''::text, ''contact''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_request_fingerprint_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_request_fingerprint_check",
   "d": "CHECK ((request_fingerprint ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_request_owner_check",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_request_owner_check",
   "d": "CHECK (((provider_operation_id IS NULL) OR (cro03c_operation_id IS NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_pkey",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_period_fkey",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_period_fkey",
   "d": "FOREIGN KEY (period) REFERENCES outscraper_budget_windows(period)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_provider_operation_id_fkey",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_provider_operation_id_fkey",
   "d": "FOREIGN KEY (provider_operation_id) REFERENCES provider_operations(id)",
   "ok": true
  }
 },
 {
  "tag": "0392_crm_outscraper_monthly_budget",
  "kind": "cons",
  "key": "outscraper_budget_requests.outscraper_budget_requests_cro03c_operation_id_fkey",
  "expected": {
   "t": "outscraper_budget_requests",
   "n": "outscraper_budget_requests_cro03c_operation_id_fkey",
   "d": "FOREIGN KEY (cro03c_operation_id) REFERENCES cro03c_stage_operations(id)",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "tables",
  "key": "team_intake_alerts",
  "expected": {
   "t": "team_intake_alerts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.event_key",
  "expected": {
   "t": "team_intake_alerts",
   "n": "event_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.event_kind",
  "expected": {
   "t": "team_intake_alerts",
   "n": "event_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.source_kind",
  "expected": {
   "t": "team_intake_alerts",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.source_id",
  "expected": {
   "t": "team_intake_alerts",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.payload",
  "expected": {
   "t": "team_intake_alerts",
   "n": "payload",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.attempt_token",
  "expected": {
   "t": "team_intake_alerts",
   "n": "attempt_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.lease_expires_at",
  "expected": {
   "t": "team_intake_alerts",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.dispatched_at",
  "expected": {
   "t": "team_intake_alerts",
   "n": "dispatched_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.last_error",
  "expected": {
   "t": "team_intake_alerts",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.provider_message_id",
  "expected": {
   "t": "team_intake_alerts",
   "n": "provider_message_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.id",
  "expected": {
   "t": "team_intake_alerts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.recipient",
  "expected": {
   "t": "team_intake_alerts",
   "n": "recipient",
   "typ": "text",
   "nn": true,
   "def": "2ed70b00d39925f4a7dbdcecd47daf88"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.state",
  "expected": {
   "t": "team_intake_alerts",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.attempt_count",
  "expected": {
   "t": "team_intake_alerts",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.next_attempt_at",
  "expected": {
   "t": "team_intake_alerts",
   "n": "next_attempt_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.created_at",
  "expected": {
   "t": "team_intake_alerts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "columns",
  "key": "team_intake_alerts.updated_at",
  "expected": {
   "t": "team_intake_alerts",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "idx",
  "key": "team_intake_alerts.team_intake_alert_due_idx",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_due_idx",
   "d": "public.team_intake_alerts USING btree (next_attempt_at, created_at) WHERE (state = ''pending''::text)",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "idx",
  "key": "team_intake_alerts.team_intake_alert_stale_idx",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_stale_idx",
   "d": "public.team_intake_alerts USING btree (lease_expires_at) WHERE (state = ''attempting''::text)",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_recipient_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_recipient_check",
   "d": "CHECK ((recipient = ''scott@libertybancard.com''::text))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_key_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_key_check",
   "d": "CHECK ((event_key = ((source_kind || '':''::text) || source_id)))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_payload_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_payload_check",
   "d": "CHECK ((jsonb_typeof(payload) = ''object''::text))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_state_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''attempting''::text, ''sent''::text, ''uncertain''::text, ''failed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_attempt_count_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_attempt_count_check",
   "d": "CHECK (((attempt_count >= 0) AND (attempt_count <= 5)))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_claim_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_claim_check",
   "d": "CHECK (((state <> ''attempting''::text) OR ((attempt_token IS NOT NULL) AND (lease_expires_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alerts_pkey",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alerts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alerts_event_key_unique",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alerts_event_key_unique",
   "d": "UNIQUE (event_key)",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_source_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_source_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''application''::text, ''introduction''::text, ''referral''::text, ''merchant_referral''::text, ''inbound''::text, ''merchant_application''::text, ''ghl_activity''::text, ''ghl_booking''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0393_team_intake_email_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_event_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_event_check",
   "d": "CHECK ((((source_kind = ''application''::text) AND (event_kind = ANY (ARRAY[''sales_agent_application''::text, ''referral_partner_application''::text]))) OR ((source_kind = ''inbound''::text) AND (event_kind = ''website_submission''::text)) OR ((source_kind = ''merchant_application''::text) AND (event_kind = ''merchant_application''::text)) OR ((source_kind = ANY (ARRAY[''introduction''::text, ''referral''::text, ''merchant_referral''::text])) AND (event_kind = ''merchant_referral''::text)) OR ((source_kind = ''ghl_activity''::text) AND (event_kind = ANY (ARRAY[''ghl_inbound_call''::text, ''ghl_inbound_sms''::text]))) OR ((source_kind = ''ghl_booking''::text) AND (event_kind = ''ghl_appointment_booked''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "tables",
  "key": "scheduled_period_receipts",
  "expected": {
   "t": "scheduled_period_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "columns",
  "key": "scheduled_period_receipts.job_key",
  "expected": {
   "t": "scheduled_period_receipts",
   "n": "job_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "columns",
  "key": "scheduled_period_receipts.period_key",
  "expected": {
   "t": "scheduled_period_receipts",
   "n": "period_key",
   "typ": "date",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "columns",
  "key": "scheduled_period_receipts.completed_at",
  "expected": {
   "t": "scheduled_period_receipts",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "columns",
  "key": "sending_identities.counter_date",
  "expected": {
   "t": "sending_identities",
   "n": "counter_date",
   "typ": "date",
   "nn": true,
   "def": "e2adc7a7969588421b5b17741b6fafd7"
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "cons",
  "key": "scheduled_period_receipts.scheduled_period_job_check",
  "expected": {
   "t": "scheduled_period_receipts",
   "n": "scheduled_period_job_check",
   "d": "CHECK ((job_key = ANY (ARRAY[''inbox-maintenance''::text, ''funnel-aggregation''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0394_phase8_period_ownership",
  "kind": "cons",
  "key": "scheduled_period_receipts.scheduled_period_receipts_pkey",
  "expected": {
   "t": "scheduled_period_receipts",
   "n": "scheduled_period_receipts_pkey",
   "d": "PRIMARY KEY (job_key, period_key)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "tables",
  "key": "ads_measurement_revocations",
  "expected": {
   "t": "ads_measurement_revocations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "tables",
  "key": "ads_attribution_snapshots",
  "expected": {
   "t": "ads_attribution_snapshots",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "tables",
  "key": "ads_offline_conversions",
  "expected": {
   "t": "ads_offline_conversions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_measurement_revocations.revoke_hash",
  "expected": {
   "t": "ads_measurement_revocations",
   "n": "revoke_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_measurement_revocations.revoked_at",
  "expected": {
   "t": "ads_measurement_revocations",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.request_id",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.contact_id",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.click_ids_ciphertext",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "click_ids_ciphertext",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.consent_version",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "consent_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.revoke_hash",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "revoke_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.revoked_at",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_attribution_snapshots.captured_at",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "captured_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.event_key",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "event_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.kind",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.source_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.attribution_request_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "attribution_request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.deal_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.occurred_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.actor_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "actor_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.reason",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.action_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "action_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.claim_token",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.lease_expires_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.dispatched_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "dispatched_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.provider_request_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "provider_request_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.provider_status",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "provider_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.diagnostic",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "diagnostic",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.last_error",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.validated_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "validated_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.customer_id",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "customer_id",
   "typ": "text",
   "nn": true,
   "def": "fcef570d7d5b131787b110bc4314ea33"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.state",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.attempt_count",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "attempt_count",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.next_attempt_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "next_attempt_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.created_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "columns",
  "key": "ads_offline_conversions.updated_at",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "idx",
  "key": "ads_attribution_snapshots.ads_attribution_revoke_idx",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_revoke_idx",
   "d": "public.ads_attribution_snapshots USING btree (revoke_hash)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "idx",
  "key": "ads_offline_conversions.ads_offline_due_idx",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_due_idx",
   "d": "public.ads_offline_conversions USING btree (next_attempt_at, created_at) WHERE (state = ANY (ARRAY[''pending''::text, ''submitted''::text, ''attempting''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_measurement_revocations.ads_measurement_revocations_revoke_hash_check",
  "expected": {
   "t": "ads_measurement_revocations",
   "n": "ads_measurement_revocations_revoke_hash_check",
   "d": "CHECK ((revoke_hash ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_measurement_revocations.ads_measurement_revocations_pkey",
  "expected": {
   "t": "ads_measurement_revocations",
   "n": "ads_measurement_revocations_pkey",
   "d": "PRIMARY KEY (revoke_hash)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_attribution_snapshots.ads_attribution_snapshots_click_ids_ciphertext_check",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_snapshots_click_ids_ciphertext_check",
   "d": "CHECK ((click_ids_ciphertext ~~ ''enc_v1:%''::text))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_attribution_snapshots.ads_attribution_snapshots_consent_version_check",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_snapshots_consent_version_check",
   "d": "CHECK ((consent_version = ''ads-measurement-v1''::text))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_attribution_snapshots.ads_attribution_snapshots_revoke_hash_check",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_snapshots_revoke_hash_check",
   "d": "CHECK ((revoke_hash ~ ''^[0-9a-f]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_attribution_snapshots.ads_attribution_snapshots_pkey",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_snapshots_pkey",
   "d": "PRIMARY KEY (request_id)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_attribution_snapshots.ads_attribution_snapshots_request_id_inbound_requests_id_fk",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_snapshots_request_id_inbound_requests_id_fk",
   "d": "FOREIGN KEY (request_id) REFERENCES inbound_requests(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_attribution_snapshots.ads_attribution_snapshots_contact_id_contacts_id_fk",
  "expected": {
   "t": "ads_attribution_snapshots",
   "n": "ads_attribution_snapshots_contact_id_contacts_id_fk",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_kind_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''qualified_lead''::text, ''closed_won''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_customer_id_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_customer_id_check",
   "d": "CHECK ((customer_id = ''3455118578''::text))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_action_id_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_action_id_check",
   "d": "CHECK ((action_id ~ ''^[0-9]+$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_state_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''attempting''::text, ''submitted''::text, ''processed''::text, ''processed_with_warnings''::text, ''failed''::text, ''uncertain''::text, ''revoked''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_attempt_count_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_attempt_count_check",
   "d": "CHECK (((attempt_count >= 0) AND (attempt_count <= 5)))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_claim_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_claim_check",
   "d": "CHECK (((state <> ''attempting''::text) OR ((claim_token IS NOT NULL) AND (lease_expires_at IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_receipt_check",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_receipt_check",
   "d": "CHECK (((state <> ALL (ARRAY[''submitted''::text, ''processed''::text, ''processed_with_warnings''::text])) OR ((provider_request_id IS NOT NULL) AND (action_id IS NOT NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_pkey",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_event_key_unique",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_event_key_unique",
   "d": "UNIQUE (event_key)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_deal_id_kind_key",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_deal_id_kind_key",
   "d": "UNIQUE (deal_id, kind)",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_attribution_fk",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_attribution_fk",
   "d": "FOREIGN KEY (attribution_request_id) REFERENCES ads_attribution_snapshots(request_id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0395_google_offline_conversions",
  "kind": "cons",
  "key": "ads_offline_conversions.ads_offline_conversions_deal_id_deals_id_fk",
  "expected": {
   "t": "ads_offline_conversions",
   "n": "ads_offline_conversions_deal_id_deals_id_fk",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "tables",
  "key": "intake_operations",
  "expected": {
   "t": "intake_operations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.source_kind",
  "expected": {
   "t": "intake_operations",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.source_id",
  "expected": {
   "t": "intake_operations",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.request_id",
  "expected": {
   "t": "intake_operations",
   "n": "request_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.task_id",
  "expected": {
   "t": "intake_operations",
   "n": "task_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.notification_id",
  "expected": {
   "t": "intake_operations",
   "n": "notification_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.ready",
  "expected": {
   "t": "intake_operations",
   "n": "ready",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.created_at",
  "expected": {
   "t": "intake_operations",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "columns",
  "key": "intake_operations.updated_at",
  "expected": {
   "t": "intake_operations",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "intake_operations.intake_operations_source_kind_check",
  "expected": {
   "t": "intake_operations",
   "n": "intake_operations_source_kind_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''forms''::text, ''merchants''::text, ''applications''::text, ''introductions''::text, ''referrals''::text, ''merchant_referrals''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "intake_operations.intake_operations_pkey",
  "expected": {
   "t": "intake_operations",
   "n": "intake_operations_pkey",
   "d": "PRIMARY KEY (source_kind, source_id)",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "intake_operations.intake_operations_request_id_fkey",
  "expected": {
   "t": "intake_operations",
   "n": "intake_operations_request_id_fkey",
   "d": "FOREIGN KEY (request_id) REFERENCES inbound_requests(id)",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "intake_operations.intake_operations_task_id_fkey",
  "expected": {
   "t": "intake_operations",
   "n": "intake_operations_task_id_fkey",
   "d": "FOREIGN KEY (task_id) REFERENCES tasks(id)",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "intake_operations.intake_operations_notification_id_fkey",
  "expected": {
   "t": "intake_operations",
   "n": "intake_operations_notification_id_fkey",
   "d": "FOREIGN KEY (notification_id) REFERENCES notifications(id)",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_source_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_source_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''application''::text, ''introduction''::text, ''referral''::text, ''merchant_referral''::text, ''inbound''::text, ''merchant_application''::text, ''ghl_activity''::text, ''ghl_booking''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0396_intake_operations",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_event_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_event_check",
   "d": "CHECK ((((source_kind = ''application''::text) AND (event_kind = ANY (ARRAY[''sales_agent_application''::text, ''referral_partner_application''::text]))) OR ((source_kind = ''inbound''::text) AND (event_kind = ''website_submission''::text)) OR ((source_kind = ''merchant_application''::text) AND (event_kind = ''merchant_application''::text)) OR ((source_kind = ANY (ARRAY[''introduction''::text, ''referral''::text, ''merchant_referral''::text])) AND (event_kind = ''merchant_referral''::text)) OR ((source_kind = ''ghl_activity''::text) AND (event_kind = ANY (ARRAY[''ghl_inbound_call''::text, ''ghl_inbound_sms''::text]))) OR ((source_kind = ''ghl_booking''::text) AND (event_kind = ''ghl_appointment_booked''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "tables",
  "key": "payarc_preparations",
  "expected": {
   "t": "payarc_preparations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "tables",
  "key": "payarc_cases",
  "expected": {
   "t": "payarc_cases",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "tables",
  "key": "payarc_correction_commands",
  "expected": {
   "t": "payarc_correction_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_preparations.application_id",
  "expected": {
   "t": "payarc_preparations",
   "n": "application_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_preparations.application_revision",
  "expected": {
   "t": "payarc_preparations",
   "n": "application_revision",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_preparations.payload_ciphertext",
  "expected": {
   "t": "payarc_preparations",
   "n": "payload_ciphertext",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_preparations.prepared_by",
  "expected": {
   "t": "payarc_preparations",
   "n": "prepared_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_preparations.prepared_at",
  "expected": {
   "t": "payarc_preparations",
   "n": "prepared_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.deal_id",
  "expected": {
   "t": "payarc_cases",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.application_id",
  "expected": {
   "t": "payarc_cases",
   "n": "application_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.contract_version",
  "expected": {
   "t": "payarc_cases",
   "n": "contract_version",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.environment",
  "expected": {
   "t": "payarc_cases",
   "n": "environment",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.merchant_code",
  "expected": {
   "t": "payarc_cases",
   "n": "merchant_code",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.owner_fingerprint",
  "expected": {
   "t": "payarc_cases",
   "n": "owner_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.payload_fingerprint",
  "expected": {
   "t": "payarc_cases",
   "n": "payload_fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.signature_lease",
  "expected": {
   "t": "payarc_cases",
   "n": "signature_lease",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.signature_started_at",
  "expected": {
   "t": "payarc_cases",
   "n": "signature_started_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.signature_sent_at",
  "expected": {
   "t": "payarc_cases",
   "n": "signature_sent_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.poll_lease",
  "expected": {
   "t": "payarc_cases",
   "n": "poll_lease",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.poll_lease_expires_at",
  "expected": {
   "t": "payarc_cases",
   "n": "poll_lease_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.last_polled_at",
  "expected": {
   "t": "payarc_cases",
   "n": "last_polled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.last_error",
  "expected": {
   "t": "payarc_cases",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.phase",
  "expected": {
   "t": "payarc_cases",
   "n": "phase",
   "typ": "text",
   "nn": true,
   "def": "f4fdc5a36bbbd3a85443af5cc23774aa"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.observation",
  "expected": {
   "t": "payarc_cases",
   "n": "observation",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.signature_state",
  "expected": {
   "t": "payarc_cases",
   "n": "signature_state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.signature_attempts",
  "expected": {
   "t": "payarc_cases",
   "n": "signature_attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.next_poll_at",
  "expected": {
   "t": "payarc_cases",
   "n": "next_poll_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.created_at",
  "expected": {
   "t": "payarc_cases",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_cases.updated_at",
  "expected": {
   "t": "payarc_cases",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.id",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.deal_id",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.application_revision",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "application_revision",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.created_by",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "created_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.started_at",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "started_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.settled_at",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "settled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.state",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "columns",
  "key": "payarc_correction_commands.created_at",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "idx",
  "key": "payarc_cases.payarc_cases_due_idx",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_due_idx",
   "d": "public.payarc_cases USING btree (next_poll_at)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "idx",
  "key": "payarc_correction_commands.payarc_correction_active_idx",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "payarc_correction_active_idx",
   "d": "UNIQUE public.payarc_correction_commands USING btree (deal_id) WHERE (state = ANY (ARRAY[''pending''::text, ''attempting''::text, ''uncertain''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_preparations.payarc_preparations_pkey",
  "expected": {
   "t": "payarc_preparations",
   "n": "payarc_preparations_pkey",
   "d": "PRIMARY KEY (application_id)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_preparations.payarc_preparations_application_id_fkey",
  "expected": {
   "t": "payarc_preparations",
   "n": "payarc_preparations_application_id_fkey",
   "d": "FOREIGN KEY (application_id) REFERENCES merchant_applications(id)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_contract_version_check",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_contract_version_check",
   "d": "CHECK ((contract_version = ''traditional-apply-v1''::text))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_environment_check",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_environment_check",
   "d": "CHECK ((environment = ANY (ARRAY[''sandbox''::text, ''production''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_signature_state_check",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_signature_state_check",
   "d": "CHECK ((signature_state = ANY (ARRAY[''pending''::text, ''attempting''::text, ''sent''::text, ''uncertain''::text, ''failed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_signature_attempts_check",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_signature_attempts_check",
   "d": "CHECK (((signature_attempts >= 0) AND (signature_attempts <= 5)))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_pkey",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_pkey",
   "d": "PRIMARY KEY (deal_id)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_environment_merchant_code_key",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_environment_merchant_code_key",
   "d": "UNIQUE (environment, merchant_code)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_deal_id_fkey",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_cases.payarc_cases_application_id_fkey",
  "expected": {
   "t": "payarc_cases",
   "n": "payarc_cases_application_id_fkey",
   "d": "FOREIGN KEY (application_id) REFERENCES merchant_applications(id)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_correction_commands.payarc_correction_commands_state_check",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "payarc_correction_commands_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''attempting''::text, ''updated''::text, ''uncertain''::text, ''failed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_correction_commands.payarc_correction_commands_pkey",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "payarc_correction_commands_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0397_payarc_traditional",
  "kind": "cons",
  "key": "payarc_correction_commands.payarc_correction_commands_deal_id_fkey",
  "expected": {
   "t": "payarc_correction_commands",
   "n": "payarc_correction_commands_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES payarc_cases(deal_id)",
   "ok": true
  }
 },
 {
  "tag": "0398_restore_outbound_admin_attestations",
  "kind": "columns",
  "key": "outbound_admin_attestations.gate_version",
  "expected": {
   "t": "outbound_admin_attestations",
   "n": "gate_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0398_restore_outbound_admin_attestations",
  "kind": "columns",
  "key": "outbound_admin_attestations.attestation_type",
  "expected": {
   "t": "outbound_admin_attestations",
   "n": "attestation_type",
   "typ": "text",
   "nn": true,
   "def": "e207549b8be3c99033b6f93b7fee6bc7"
  }
 },
 {
  "tag": "0398_restore_outbound_admin_attestations",
  "kind": "idx",
  "key": "outbound_admin_attestations.outbound_attestations_gate_key_idx",
  "expected": {
   "t": "outbound_admin_attestations",
   "n": "outbound_attestations_gate_key_idx",
   "d": "public.outbound_admin_attestations USING btree (gate_key, attested_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0398_restore_outbound_admin_attestations",
  "kind": "idx",
  "key": "outbound_admin_attestations.outbound_attestations_gate_version_idx",
  "expected": {
   "t": "outbound_admin_attestations",
   "n": "outbound_attestations_gate_version_idx",
   "d": "public.outbound_admin_attestations USING btree (gate_key, gate_version, attested_at DESC) WHERE (superseded = false)",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "tables",
  "key": "ghl_booking_sms_consent_checks",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.state",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.next_check_at",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "next_check_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.appointment_id",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "appointment_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.request_id",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.booking_created_at",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "booking_created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.booking_start_time",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "booking_start_time",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.submission_id",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "submission_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.consent_event_id",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "consent_event_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.reason",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "columns",
  "key": "ghl_booking_sms_consent_checks.updated_at",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "idx",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_due_idx",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_due_idx",
   "d": "public.ghl_booking_sms_consent_checks USING btree (next_check_at) WHERE (state = ''pending''::text)",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_state_check",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''opted_in''::text, ''not_opted_in''::text, ''review_required''::text, ''cancelled''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_pkey",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_pkey",
   "d": "PRIMARY KEY (appointment_id)",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_request_id_key",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_request_id_key",
   "d": "UNIQUE (request_id)",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_submission_id_key",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_submission_id_key",
   "d": "UNIQUE (submission_id)",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_appointment_id_fkey",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_appointment_id_fkey",
   "d": "FOREIGN KEY (appointment_id) REFERENCES ghl_appointment_state(appointment_id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_request_id_fkey",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_request_id_fkey",
   "d": "FOREIGN KEY (request_id) REFERENCES inbound_requests(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "ghl_booking_sms_consent_checks.ghl_booking_sms_consent_checks_consent_event_id_fkey",
  "expected": {
   "t": "ghl_booking_sms_consent_checks",
   "n": "ghl_booking_sms_consent_checks_consent_event_id_fkey",
   "d": "FOREIGN KEY (consent_event_id) REFERENCES consent_audit_logs(id)",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_source_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_source_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''application''::text, ''introduction''::text, ''referral''::text, ''merchant_referral''::text, ''inbound''::text, ''merchant_application''::text, ''ghl_activity''::text, ''ghl_booking''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0399_ghl_booking_consent_and_staff_alerts",
  "kind": "cons",
  "key": "team_intake_alerts.team_intake_alert_event_check",
  "expected": {
   "t": "team_intake_alerts",
   "n": "team_intake_alert_event_check",
   "d": "CHECK ((((source_kind = ''application''::text) AND (event_kind = ANY (ARRAY[''sales_agent_application''::text, ''referral_partner_application''::text]))) OR ((source_kind = ''inbound''::text) AND (event_kind = ''website_submission''::text)) OR ((source_kind = ''merchant_application''::text) AND (event_kind = ''merchant_application''::text)) OR ((source_kind = ANY (ARRAY[''introduction''::text, ''referral''::text, ''merchant_referral''::text])) AND (event_kind = ''merchant_referral''::text)) OR ((source_kind = ''ghl_activity''::text) AND (event_kind = ANY (ARRAY[''ghl_inbound_call''::text, ''ghl_inbound_sms''::text]))) OR ((source_kind = ''ghl_booking''::text) AND (event_kind = ''ghl_appointment_booked''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "tables",
  "key": "email_engagement_signals",
  "expected": {
   "t": "email_engagement_signals",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "columns",
  "key": "email_engagement_signals.source",
  "expected": {
   "t": "email_engagement_signals",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "columns",
  "key": "email_engagement_signals.message_id",
  "expected": {
   "t": "email_engagement_signals",
   "n": "message_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "columns",
  "key": "email_engagement_signals.signal",
  "expected": {
   "t": "email_engagement_signals",
   "n": "signal",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "columns",
  "key": "email_engagement_signals.observed_at",
  "expected": {
   "t": "email_engagement_signals",
   "n": "observed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "idx",
  "key": "cro07_verified_outcomes.cro07_provider_engagement_exposure_idx",
  "expected": {
   "t": "cro07_verified_outcomes",
   "n": "cro07_provider_engagement_exposure_idx",
   "d": "public.cro07_verified_outcomes USING btree (exposure_id) WHERE ((receipt_kind = ''signed_provider''::text) AND (kind = ANY (ARRAY[''open''::text, ''click''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "cons",
  "key": "email_engagement_signals.email_engagement_signal_chk",
  "expected": {
   "t": "email_engagement_signals",
   "n": "email_engagement_signal_chk",
   "d": "CHECK ((signal = ANY (ARRAY[''open''::text, ''click''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "cons",
  "key": "email_engagement_signals.email_engagement_signals_pkey",
  "expected": {
   "t": "email_engagement_signals",
   "n": "email_engagement_signals_pkey",
   "d": "PRIMARY KEY (source, message_id, signal)",
   "ok": true
  }
 },
 {
  "tag": "0400_email_engagement_signals",
  "kind": "cons",
  "key": "email_engagement_signals.email_engagement_source_chk",
  "expected": {
   "t": "email_engagement_signals",
   "n": "email_engagement_source_chk",
   "d": "CHECK ((source = ANY (ARRAY[''sequence''::text, ''campaign''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "tables",
  "key": "voice_call_events",
  "expected": {
   "t": "voice_call_events",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "tables",
  "key": "staff_test_records",
  "expected": {
   "t": "staff_test_records",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "staff_test_records.source_kind",
  "expected": {
   "t": "staff_test_records",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "staff_test_records.source_id",
  "expected": {
   "t": "staff_test_records",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "staff_test_records.reason",
  "expected": {
   "t": "staff_test_records",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "staff_test_records.marked_by",
  "expected": {
   "t": "staff_test_records",
   "n": "marked_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "staff_test_records.created_at",
  "expected": {
   "t": "staff_test_records",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.provider_message_id",
  "expected": {
   "t": "voice_call_events",
   "n": "provider_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.call_key",
  "expected": {
   "t": "voice_call_events",
   "n": "call_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.called_number",
  "expected": {
   "t": "voice_call_events",
   "n": "called_number",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.caller_number",
  "expected": {
   "t": "voice_call_events",
   "n": "caller_number",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.caller_name",
  "expected": {
   "t": "voice_call_events",
   "n": "caller_name",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.call_state",
  "expected": {
   "t": "voice_call_events",
   "n": "call_state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.occurred_at",
  "expected": {
   "t": "voice_call_events",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.contact_id",
  "expected": {
   "t": "voice_call_events",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.task_id",
  "expected": {
   "t": "voice_call_events",
   "n": "task_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.id",
  "expected": {
   "t": "voice_call_events",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.provider",
  "expected": {
   "t": "voice_call_events",
   "n": "provider",
   "typ": "text",
   "nn": true,
   "def": "51db252b1da8baa652c0fac3be02206d"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.created_at",
  "expected": {
   "t": "voice_call_events",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.provider_status",
  "expected": {
   "t": "voice_call_events",
   "n": "provider_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "columns",
  "key": "voice_call_events.duration_seconds",
  "expected": {
   "t": "voice_call_events",
   "n": "duration_seconds",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "idx",
  "key": "voice_call_events.voice_call_events_occurred_idx",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_occurred_idx",
   "d": "public.voice_call_events USING btree (occurred_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "staff_test_records.staff_test_records_pkey",
  "expected": {
   "t": "staff_test_records",
   "n": "staff_test_records_pkey",
   "d": "PRIMARY KEY (source_kind, source_id)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_state_check",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_state_check",
   "d": "CHECK ((call_state = ANY (ARRAY[''missed''::text, ''voicemail''::text, ''answered''::text, ''unknown''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_pkey",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_message_uidx",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_message_uidx",
   "d": "UNIQUE (provider, provider_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_call_key_uidx",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_call_key_uidx",
   "d": "UNIQUE (provider, call_key)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_contact_id_fkey",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_task_id_fkey",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_task_id_fkey",
   "d": "FOREIGN KEY (task_id) REFERENCES tasks(id)",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_provider_check",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_provider_check",
   "d": "CHECK ((provider = ANY (ARRAY[''google_voice''::text, ''ghl''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0401_staff_test_records_and_voice_calls",
  "kind": "cons",
  "key": "staff_test_records.staff_test_records_kind_check",
  "expected": {
   "t": "staff_test_records",
   "n": "staff_test_records_kind_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''forms''::text, ''merchants''::text, ''applications''::text, ''introductions''::text, ''referrals''::text, ''merchant_referrals''::text, ''contacts''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0402_ghl_call_followups",
  "kind": "columns",
  "key": "voice_call_events.provider_status",
  "expected": {
   "t": "voice_call_events",
   "n": "provider_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0402_ghl_call_followups",
  "kind": "columns",
  "key": "voice_call_events.duration_seconds",
  "expected": {
   "t": "voice_call_events",
   "n": "duration_seconds",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0402_ghl_call_followups",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_provider_check",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_provider_check",
   "d": "CHECK ((provider = ANY (ARRAY[''google_voice''::text, ''ghl''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0403_staff_test_contacts",
  "kind": "cons",
  "key": "staff_test_records.staff_test_records_kind_check",
  "expected": {
   "t": "staff_test_records",
   "n": "staff_test_records_kind_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''forms''::text, ''merchants''::text, ''applications''::text, ''introductions''::text, ''referrals''::text, ''merchant_referrals''::text, ''contacts''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "tables",
  "key": "employee_training_progress",
  "expected": {
   "t": "employee_training_progress",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.user_id",
  "expected": {
   "t": "employee_training_progress",
   "n": "user_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.guide_id",
  "expected": {
   "t": "employee_training_progress",
   "n": "guide_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.assigned_at",
  "expected": {
   "t": "employee_training_progress",
   "n": "assigned_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.assigned_by",
  "expected": {
   "t": "employee_training_progress",
   "n": "assigned_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.due_on",
  "expected": {
   "t": "employee_training_progress",
   "n": "due_on",
   "typ": "date",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.completed_at",
  "expected": {
   "t": "employee_training_progress",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.signed_off_at",
  "expected": {
   "t": "employee_training_progress",
   "n": "signed_off_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "columns",
  "key": "employee_training_progress.signed_off_by",
  "expected": {
   "t": "employee_training_progress",
   "n": "signed_off_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "cons",
  "key": "employee_training_progress.employee_training_progress_guide_chk",
  "expected": {
   "t": "employee_training_progress",
   "n": "employee_training_progress_guide_chk",
   "d": "CHECK ((guide_id = ANY (ARRAY[''prospecting''::text, ''how-to-sell''::text, ''statement-review''::text, ''closing''::text, ''onboarding''::text, ''quick-start''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "cons",
  "key": "employee_training_progress.employee_training_progress_signoff_chk",
  "expected": {
   "t": "employee_training_progress",
   "n": "employee_training_progress_signoff_chk",
   "d": "CHECK (((signed_off_at IS NULL) OR (completed_at IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "cons",
  "key": "employee_training_progress.employee_training_progress_pkey",
  "expected": {
   "t": "employee_training_progress",
   "n": "employee_training_progress_pkey",
   "d": "PRIMARY KEY (user_id, guide_id)",
   "ok": true
  }
 },
 {
  "tag": "0404_employee_training_progress",
  "kind": "cons",
  "key": "employee_training_progress.employee_training_progress_user_id_fkey",
  "expected": {
   "t": "employee_training_progress",
   "n": "employee_training_progress_user_id_fkey",
   "d": "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "tables",
  "key": "voice_call_events",
  "expected": {
   "t": "voice_call_events",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "tables",
  "key": "staff_test_records",
  "expected": {
   "t": "staff_test_records",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "staff_test_records.source_kind",
  "expected": {
   "t": "staff_test_records",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "staff_test_records.source_id",
  "expected": {
   "t": "staff_test_records",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "staff_test_records.reason",
  "expected": {
   "t": "staff_test_records",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "staff_test_records.marked_by",
  "expected": {
   "t": "staff_test_records",
   "n": "marked_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "staff_test_records.created_at",
  "expected": {
   "t": "staff_test_records",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.provider_message_id",
  "expected": {
   "t": "voice_call_events",
   "n": "provider_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.call_key",
  "expected": {
   "t": "voice_call_events",
   "n": "call_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.called_number",
  "expected": {
   "t": "voice_call_events",
   "n": "called_number",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.caller_number",
  "expected": {
   "t": "voice_call_events",
   "n": "caller_number",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.caller_name",
  "expected": {
   "t": "voice_call_events",
   "n": "caller_name",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.call_state",
  "expected": {
   "t": "voice_call_events",
   "n": "call_state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.occurred_at",
  "expected": {
   "t": "voice_call_events",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.contact_id",
  "expected": {
   "t": "voice_call_events",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.task_id",
  "expected": {
   "t": "voice_call_events",
   "n": "task_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.id",
  "expected": {
   "t": "voice_call_events",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.provider",
  "expected": {
   "t": "voice_call_events",
   "n": "provider",
   "typ": "text",
   "nn": true,
   "def": "51db252b1da8baa652c0fac3be02206d"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.created_at",
  "expected": {
   "t": "voice_call_events",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.provider_status",
  "expected": {
   "t": "voice_call_events",
   "n": "provider_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "columns",
  "key": "voice_call_events.duration_seconds",
  "expected": {
   "t": "voice_call_events",
   "n": "duration_seconds",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "idx",
  "key": "voice_call_events.voice_call_events_occurred_idx",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_occurred_idx",
   "d": "public.voice_call_events USING btree (occurred_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "staff_test_records.staff_test_records_pkey",
  "expected": {
   "t": "staff_test_records",
   "n": "staff_test_records_pkey",
   "d": "PRIMARY KEY (source_kind, source_id)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_state_check",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_state_check",
   "d": "CHECK ((call_state = ANY (ARRAY[''missed''::text, ''voicemail''::text, ''answered''::text, ''unknown''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_pkey",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_message_uidx",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_message_uidx",
   "d": "UNIQUE (provider, provider_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_call_key_uidx",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_call_key_uidx",
   "d": "UNIQUE (provider, call_key)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_contact_id_fkey",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_task_id_fkey",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_task_id_fkey",
   "d": "FOREIGN KEY (task_id) REFERENCES tasks(id)",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "voice_call_events.voice_call_events_provider_check",
  "expected": {
   "t": "voice_call_events",
   "n": "voice_call_events_provider_check",
   "d": "CHECK ((provider = ANY (ARRAY[''google_voice''::text, ''ghl''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0405_reconcile_voice_and_staff_test_schema",
  "kind": "cons",
  "key": "staff_test_records.staff_test_records_kind_check",
  "expected": {
   "t": "staff_test_records",
   "n": "staff_test_records_kind_check",
   "d": "CHECK ((source_kind = ANY (ARRAY[''forms''::text, ''merchants''::text, ''applications''::text, ''introductions''::text, ''referrals''::text, ''merchant_referrals''::text, ''contacts''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "tables",
  "key": "sfp_seed_sent_emails",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "outbound_send_log.sent_content",
  "expected": {
   "t": "outbound_send_log",
   "n": "sent_content",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.occurrence_id",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "occurrence_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.recipient",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "recipient",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.sender",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "sender",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.subject",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "subject",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.step",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "step",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.sent_at",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "sent_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.content",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "content",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.id",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "425a312a946d7323c9667f5cdd25fa6a"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.smtp_receipt",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "smtp_receipt",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "cons",
  "key": "sfp_seed_sent_emails.sfp_seed_sent_emails_pkey",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "sfp_seed_sent_emails_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0406_sent_email_content",
  "kind": "cons",
  "key": "sfp_seed_sent_emails.sfp_seed_sent_emails_occurrence_id_key",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "sfp_seed_sent_emails_occurrence_id_key",
   "d": "UNIQUE (occurrence_id)",
   "ok": true
  }
 },
 {
  "tag": "0407_mailforge_smtp_receipts",
  "kind": "columns",
  "key": "outbound_send_log.smtp_receipt",
  "expected": {
   "t": "outbound_send_log",
   "n": "smtp_receipt",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0407_mailforge_smtp_receipts",
  "kind": "columns",
  "key": "sfp_seed_sent_emails.smtp_receipt",
  "expected": {
   "t": "sfp_seed_sent_emails",
   "n": "smtp_receipt",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "tables",
  "key": "intake_evidence",
  "expected": {
   "t": "intake_evidence",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.receipt",
  "expected": {
   "t": "intake_evidence",
   "n": "receipt",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.domain",
  "expected": {
   "t": "intake_evidence",
   "n": "domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.dns_at",
  "expected": {
   "t": "intake_evidence",
   "n": "dns_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.network_token",
  "expected": {
   "t": "intake_evidence",
   "n": "network_token",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.session_token",
  "expected": {
   "t": "intake_evidence",
   "n": "session_token",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.wording_token",
  "expected": {
   "t": "intake_evidence",
   "n": "wording_token",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.facts",
  "expected": {
   "t": "intake_evidence",
   "n": "facts",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.reviewed_by",
  "expected": {
   "t": "intake_evidence",
   "n": "reviewed_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.reviewed_at",
  "expected": {
   "t": "intake_evidence",
   "n": "reviewed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.received_at",
  "expected": {
   "t": "intake_evidence",
   "n": "received_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "columns",
  "key": "intake_evidence.hosts",
  "expected": {
   "t": "intake_evidence",
   "n": "hosts",
   "typ": "text[]",
   "nn": true,
   "def": "f81a5133416544064d5b9b182f73a6e1"
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "idx",
  "key": "intake_evidence.intake_evidence_received_idx",
  "expected": {
   "t": "intake_evidence",
   "n": "intake_evidence_received_idx",
   "d": "public.intake_evidence USING btree (received_at)",
   "ok": true
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "idx",
  "key": "intake_evidence.intake_evidence_dns_idx",
  "expected": {
   "t": "intake_evidence",
   "n": "intake_evidence_dns_idx",
   "d": "public.intake_evidence USING btree (received_at) WHERE ((dns_at IS NULL) AND (domain IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "cons",
  "key": "intake_evidence.intake_evidence_check",
  "expected": {
   "t": "intake_evidence",
   "n": "intake_evidence_check",
   "d": "CHECK (((reviewed_at IS NULL) = (reviewed_by IS NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0408_intake_evidence",
  "kind": "cons",
  "key": "intake_evidence.intake_evidence_pkey",
  "expected": {
   "t": "intake_evidence",
   "n": "intake_evidence_pkey",
   "d": "PRIMARY KEY (receipt)",
   "ok": true
  }
 },
 {
  "tag": "0409_communication_retention",
  "kind": "columns",
  "key": "communication_events.receipt_key",
  "expected": {
   "t": "communication_events",
   "n": "receipt_key",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0409_communication_retention",
  "kind": "idx",
  "key": "communication_events.comm_receipt_key_uidx",
  "expected": {
   "t": "communication_events",
   "n": "comm_receipt_key_uidx",
   "d": "UNIQUE public.communication_events USING btree (receipt_key)",
   "ok": true
  }
 },
 {
  "tag": "0409_communication_retention",
  "kind": "cons",
  "key": "communication_events.communication_events_contact_id_fkey",
  "expected": {
   "t": "communication_events",
   "n": "communication_events_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "tables",
  "key": "crm_deal_changes",
  "expected": {
   "t": "crm_deal_changes",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "columns",
  "key": "crm_deal_changes.actor_id",
  "expected": {
   "t": "crm_deal_changes",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "columns",
  "key": "crm_deal_changes.command_id",
  "expected": {
   "t": "crm_deal_changes",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "columns",
  "key": "crm_deal_changes.operation",
  "expected": {
   "t": "crm_deal_changes",
   "n": "operation",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "columns",
  "key": "crm_deal_changes.selection",
  "expected": {
   "t": "crm_deal_changes",
   "n": "selection",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "columns",
  "key": "crm_deal_changes.changed_at",
  "expected": {
   "t": "crm_deal_changes",
   "n": "changed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "cons",
  "key": "crm_deal_changes.crm_deal_changes_operation_check",
  "expected": {
   "t": "crm_deal_changes",
   "n": "crm_deal_changes_operation_check",
   "d": "CHECK ((operation = ANY (ARRAY[''archive''::text, ''restore''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0410_local_deal_changes",
  "kind": "cons",
  "key": "crm_deal_changes.crm_deal_changes_pkey",
  "expected": {
   "t": "crm_deal_changes",
   "n": "crm_deal_changes_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "tables",
  "key": "crm_collaborations",
  "expected": {
   "t": "crm_collaborations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "tables",
  "key": "crm_delegations",
  "expected": {
   "t": "crm_delegations",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "tables",
  "key": "crm_collaboration_commands",
  "expected": {
   "t": "crm_collaboration_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.deal_id",
  "expected": {
   "t": "crm_collaborations",
   "n": "deal_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.company_id",
  "expected": {
   "t": "crm_collaborations",
   "n": "company_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.owner_id",
  "expected": {
   "t": "crm_collaborations",
   "n": "owner_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.member_id",
  "expected": {
   "t": "crm_collaborations",
   "n": "member_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.granted_by",
  "expected": {
   "t": "crm_collaborations",
   "n": "granted_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.command_id",
  "expected": {
   "t": "crm_collaborations",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.expires_at",
  "expected": {
   "t": "crm_collaborations",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.revoked_at",
  "expected": {
   "t": "crm_collaborations",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.revoked_by",
  "expected": {
   "t": "crm_collaborations",
   "n": "revoked_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.reason",
  "expected": {
   "t": "crm_collaborations",
   "n": "reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.id",
  "expected": {
   "t": "crm_collaborations",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "d8210e615e5c33df599f644c45521ff2"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.version",
  "expected": {
   "t": "crm_collaborations",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.operations",
  "expected": {
   "t": "crm_collaborations",
   "n": "operations",
   "typ": "text[]",
   "nn": true,
   "def": "370ff558dfe1ec7fd423835cfd77d1a5"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaborations.granted_at",
  "expected": {
   "t": "crm_collaborations",
   "n": "granted_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.grant_id",
  "expected": {
   "t": "crm_delegations",
   "n": "grant_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.task",
  "expected": {
   "t": "crm_delegations",
   "n": "task",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.created_by",
  "expected": {
   "t": "crm_delegations",
   "n": "created_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.command_id",
  "expected": {
   "t": "crm_delegations",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.accepted_at",
  "expected": {
   "t": "crm_delegations",
   "n": "accepted_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.declined_at",
  "expected": {
   "t": "crm_delegations",
   "n": "declined_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.completed_at",
  "expected": {
   "t": "crm_delegations",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.id",
  "expected": {
   "t": "crm_delegations",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "0976706d5faf836c9a0db7a0fe387b44"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_delegations.created_at",
  "expected": {
   "t": "crm_delegations",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaboration_commands.actor_id",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaboration_commands.command_id",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaboration_commands.fingerprint",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaboration_commands.grant_id",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "grant_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaboration_commands.receipt",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "receipt",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "columns",
  "key": "crm_collaboration_commands.created_at",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "idx",
  "key": "crm_collaborations.crm_current_deal_member",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_current_deal_member",
   "d": "UNIQUE public.crm_collaborations USING btree (deal_id, member_id) WHERE (revoked_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "idx",
  "key": "crm_collaborations.crm_current_company_member",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_current_company_member",
   "d": "UNIQUE public.crm_collaborations USING btree (company_id, member_id) WHERE (revoked_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "idx",
  "key": "crm_collaborations.crm_member_grants",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_member_grants",
   "d": "public.crm_collaborations USING btree (member_id) WHERE (revoked_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "idx",
  "key": "crm_delegations.crm_delegated_work",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegated_work",
   "d": "public.crm_delegations USING btree (grant_id, id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_deal_id_fkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_company_id_fkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_company_id_fkey",
   "d": "FOREIGN KEY (company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_owner_id_fkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_owner_id_fkey",
   "d": "FOREIGN KEY (owner_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_member_id_fkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_member_id_fkey",
   "d": "FOREIGN KEY (member_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_granted_by_fkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_granted_by_fkey",
   "d": "FOREIGN KEY (granted_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_revoked_by_fkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_revoked_by_fkey",
   "d": "FOREIGN KEY (revoked_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_operations_check",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_operations_check",
   "d": "CHECK ((operations = ARRAY[''summary''::text, ''respond_to_task''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_check",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_check",
   "d": "CHECK (((num_nonnulls(deal_id, company_id) = 1) AND ((owner_id)::text <> (member_id)::text)))",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_pkey",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaborations.crm_collaborations_granted_by_command_id_key",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaborations_granted_by_command_id_key",
   "d": "UNIQUE (granted_by, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_task_check",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_task_check",
   "d": "CHECK (((length(TRIM(BOTH FROM task)) >= 1) AND (length(TRIM(BOTH FROM task)) <= 180)))",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_check",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_check",
   "d": "CHECK (((declined_at IS NULL) OR (accepted_at IS NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_check1",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_check1",
   "d": "CHECK (((completed_at IS NULL) OR (accepted_at IS NOT NULL)))",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_pkey",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_created_by_command_id_key",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_created_by_command_id_key",
   "d": "UNIQUE (created_by, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_grant_id_fkey",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_grant_id_fkey",
   "d": "FOREIGN KEY (grant_id) REFERENCES crm_collaborations(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_delegations.crm_delegations_created_by_fkey",
  "expected": {
   "t": "crm_delegations",
   "n": "crm_delegations_created_by_fkey",
   "d": "FOREIGN KEY (created_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaboration_commands.crm_collaboration_commands_pkey",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "crm_collaboration_commands_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaboration_commands.crm_collaboration_commands_actor_id_fkey",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "crm_collaboration_commands_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "cons",
  "key": "crm_collaboration_commands.crm_collaboration_commands_grant_id_fkey",
  "expected": {
   "t": "crm_collaboration_commands",
   "n": "crm_collaboration_commands_grant_id_fkey",
   "d": "FOREIGN KEY (grant_id) REFERENCES crm_collaborations(id)",
   "ok": true
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "func",
  "key": "crm_end_collaboration().crm_end_collaboration",
  "expected": {
   "n": "crm_end_collaboration",
   "t": "crm_end_collaboration()",
   "d": "b393ea86a0c97dfcbb9a7182bce15289"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "func",
  "key": "crm_end_contact_sharing().crm_end_contact_sharing",
  "expected": {
   "n": "crm_end_contact_sharing",
   "t": "crm_end_contact_sharing()",
   "d": "a69dc7820d8468425808bd0663adcc00"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "func",
  "key": "crm_fence_revocation().crm_fence_revocation",
  "expected": {
   "n": "crm_fence_revocation",
   "t": "crm_fence_revocation()",
   "d": "d3097966d047c0f351ccda8510c80866"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "func",
  "key": "crm_end_marked_test_sharing().crm_end_marked_test_sharing",
  "expected": {
   "n": "crm_end_marked_test_sharing",
   "t": "crm_end_marked_test_sharing()",
   "d": "878444a1d063aeb05af2886e459d8842"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "trig",
  "key": "deals.crm_end_deal_sharing",
  "expected": {
   "t": "deals",
   "n": "crm_end_deal_sharing",
   "d": "CREATE TRIGGER crm_end_deal_sharing AFTER UPDATE ON public.deals FOR EACH ROW WHEN ((((((old.owner IS DISTINCT FROM new.owner) OR (old.contact_id IS DISTINCT FROM new.contact_id)) OR (old.company_id IS DISTINCT FROM new.company_id)) OR (old.record_class IS DISTINCT FROM new.record_class)) OR (old.archived_at IS DISTINCT FROM new.archived_at))) EXECUTE FUNCTION crm_end_collaboration()",
   "ok": "O"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "trig",
  "key": "companies.crm_end_company_sharing",
  "expected": {
   "t": "companies",
   "n": "crm_end_company_sharing",
   "d": "CREATE TRIGGER crm_end_company_sharing AFTER UPDATE ON public.companies FOR EACH ROW WHEN ((((old.created_by_user_id)::text IS DISTINCT FROM (new.created_by_user_id)::text) OR (old.record_class IS DISTINCT FROM new.record_class))) EXECUTE FUNCTION crm_end_collaboration()",
   "ok": "O"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "trig",
  "key": "users.crm_end_account_sharing",
  "expected": {
   "t": "users",
   "n": "crm_end_account_sharing",
   "d": "CREATE TRIGGER crm_end_account_sharing AFTER UPDATE ON public.users FOR EACH ROW WHEN (((((old.role)::text IS DISTINCT FROM (new.role)::text) OR ((old.email)::text IS DISTINCT FROM (new.email)::text)) OR ((old.account_state)::text IS DISTINCT FROM (new.account_state)::text))) EXECUTE FUNCTION crm_end_collaboration()",
   "ok": "O"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "trig",
  "key": "contacts.crm_end_contact_sharing",
  "expected": {
   "t": "contacts",
   "n": "crm_end_contact_sharing",
   "d": "CREATE TRIGGER crm_end_contact_sharing AFTER UPDATE ON public.contacts FOR EACH ROW WHEN ((((old.archived_at IS DISTINCT FROM new.archived_at) OR (old.record_class IS DISTINCT FROM new.record_class)) OR ((lower(btrim(((COALESCE(new.first_name, ''''::text) || '' ''::text) || COALESCE(new.last_name, ''''::text)))) = ''liberty qatest''::text) AND (lower(COALESCE(new.email, ''''::text)) ~ ''^no-email-[0-9a-f-]+@no-email[.]libertybancard[.]internal$''::text) AND (\"right\"(regexp_replace(COALESCE(new.phone, ''''::text), ''[^0-9]''::text, ''''::text, ''g''::text), 7) ~ ''^55501[0-9]{2}$''::text)))) EXECUTE FUNCTION crm_end_contact_sharing()",
   "ok": "O"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "trig",
  "key": "crm_collaborations.crm_collaboration_version",
  "expected": {
   "t": "crm_collaborations",
   "n": "crm_collaboration_version",
   "d": "CREATE TRIGGER crm_collaboration_version BEFORE UPDATE ON public.crm_collaborations FOR EACH ROW EXECUTE FUNCTION crm_fence_revocation()",
   "ok": "O"
  }
 },
 {
  "tag": "0411_record_collaboration",
  "kind": "trig",
  "key": "staff_test_records.crm_end_marked_test_sharing",
  "expected": {
   "t": "staff_test_records",
   "n": "crm_end_marked_test_sharing",
   "d": "CREATE TRIGGER crm_end_marked_test_sharing AFTER INSERT OR UPDATE ON public.staff_test_records FOR EACH ROW EXECUTE FUNCTION crm_end_marked_test_sharing()",
   "ok": "O"
  }
 },
 {
  "tag": "0412_company_edit_versions",
  "kind": "columns",
  "key": "companies.edit_version",
  "expected": {
   "t": "companies",
   "n": "edit_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0412_company_edit_versions",
  "kind": "func",
  "key": "crm_bump_company_version().crm_bump_company_version",
  "expected": {
   "n": "crm_bump_company_version",
   "t": "crm_bump_company_version()",
   "d": "0bb3d062d3fd8886e55c481e85d1b1d2"
  }
 },
 {
  "tag": "0412_company_edit_versions",
  "kind": "trig",
  "key": "companies.crm_company_edit_version",
  "expected": {
   "t": "companies",
   "n": "crm_company_edit_version",
   "d": "CREATE TRIGGER crm_company_edit_version BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION crm_bump_company_version()",
   "ok": "O"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "tables",
  "key": "crm_business_company_links",
  "expected": {
   "t": "crm_business_company_links",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.id",
  "expected": {
   "t": "crm_business_company_links",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "6e542b57e801d071ba895817fb1658f8"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.company_id",
  "expected": {
   "t": "crm_business_company_links",
   "n": "company_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.business_id",
  "expected": {
   "t": "crm_business_company_links",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.relationship",
  "expected": {
   "t": "crm_business_company_links",
   "n": "relationship",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.source_kind",
  "expected": {
   "t": "crm_business_company_links",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.source_id",
  "expected": {
   "t": "crm_business_company_links",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.reason",
  "expected": {
   "t": "crm_business_company_links",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.reviewed_by",
  "expected": {
   "t": "crm_business_company_links",
   "n": "reviewed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.command_id",
  "expected": {
   "t": "crm_business_company_links",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.archived_at",
  "expected": {
   "t": "crm_business_company_links",
   "n": "archived_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.archived_by",
  "expected": {
   "t": "crm_business_company_links",
   "n": "archived_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.created_at",
  "expected": {
   "t": "crm_business_company_links",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "columns",
  "key": "crm_business_company_links.version",
  "expected": {
   "t": "crm_business_company_links",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "idx",
  "key": "crm_business_company_links.crm_one_workspace_per_business",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_one_workspace_per_business",
   "d": "UNIQUE public.crm_business_company_links USING btree (business_id) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "idx",
  "key": "crm_business_company_links.crm_company_business_active",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_company_business_active",
   "d": "UNIQUE public.crm_business_company_links USING btree (company_id, business_id) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_company_id_fkey",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_company_id_fkey",
   "d": "FOREIGN KEY (company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_business_id_fkey",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_reviewed_by_fkey",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_reviewed_by_fkey",
   "d": "FOREIGN KEY (reviewed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_archived_by_fkey",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_archived_by_fkey",
   "d": "FOREIGN KEY (archived_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_relationship_check",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_relationship_check",
   "d": "CHECK ((relationship = ANY (ARRAY[''legal_entity''::text, ''dba''::text, ''location''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_reason_check",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_reason_check",
   "d": "CHECK (((length(TRIM(BOTH FROM reason)) >= 10) AND (length(TRIM(BOTH FROM reason)) <= 2000)))",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_version_check",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_pkey",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0413_reviewed_business_company_links",
  "kind": "cons",
  "key": "crm_business_company_links.crm_business_company_links_reviewed_by_command_id_key",
  "expected": {
   "t": "crm_business_company_links",
   "n": "crm_business_company_links_reviewed_by_command_id_key",
   "d": "UNIQUE (reviewed_by, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "tables",
  "key": "crm_company_relationship_reviews",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "tables",
  "key": "crm_company_relationships",
  "expected": {
   "t": "crm_company_relationships",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.company_id",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "company_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.business_id",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.source_kind",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.source_id",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.snapshot_hash",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "snapshot_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.reason",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.proposed_by",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "proposed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.reviewed_by",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "reviewed_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.reviewed_at",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "reviewed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.link_id",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "link_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.id",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "29be7f20584d846242cf30292b9bfaee"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.status",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.created_at",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationship_reviews.version",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.parent_company_id",
  "expected": {
   "t": "crm_company_relationships",
   "n": "parent_company_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.child_company_id",
  "expected": {
   "t": "crm_company_relationships",
   "n": "child_company_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.relationship",
  "expected": {
   "t": "crm_company_relationships",
   "n": "relationship",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.reviewed_by",
  "expected": {
   "t": "crm_company_relationships",
   "n": "reviewed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.reason",
  "expected": {
   "t": "crm_company_relationships",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.archived_at",
  "expected": {
   "t": "crm_company_relationships",
   "n": "archived_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.id",
  "expected": {
   "t": "crm_company_relationships",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "1f7ad968bcd89b02be597cc96546baa3"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "columns",
  "key": "crm_company_relationships.created_at",
  "expected": {
   "t": "crm_company_relationships",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "idx",
  "key": "crm_company_relationships.crm_company_relationship_active",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationship_active",
   "d": "UNIQUE public.crm_company_relationships USING btree (parent_company_id, child_company_id, relationship) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_status_check",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_status_check",
   "d": "CHECK ((status = ANY (ARRAY[''pending''::text, ''accepted''::text, ''rejected''::text, ''archived''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_reason_check",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_reason_check",
   "d": "CHECK (((length(TRIM(BOTH FROM reason)) >= 10) AND (length(TRIM(BOTH FROM reason)) <= 2000)))",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_version_check",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_pkey",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_revi_company_id_business_id_source_key",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_revi_company_id_business_id_source_key",
   "d": "UNIQUE (company_id, business_id, source_kind, source_id, snapshot_hash)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_company_id_fkey",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_company_id_fkey",
   "d": "FOREIGN KEY (company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_business_id_fkey",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_proposed_by_fkey",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_proposed_by_fkey",
   "d": "FOREIGN KEY (proposed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_reviewed_by_fkey",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_reviewed_by_fkey",
   "d": "FOREIGN KEY (reviewed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationship_reviews.crm_company_relationship_reviews_link_id_fkey",
  "expected": {
   "t": "crm_company_relationship_reviews",
   "n": "crm_company_relationship_reviews_link_id_fkey",
   "d": "FOREIGN KEY (link_id) REFERENCES crm_business_company_links(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationships.crm_company_relationships_relationship_check",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationships_relationship_check",
   "d": "CHECK ((relationship = ANY (ARRAY[''parent''::text, ''location''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationships.crm_company_relationships_check",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationships_check",
   "d": "CHECK ((parent_company_id <> child_company_id))",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationships.crm_company_relationships_pkey",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationships_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationships.crm_company_relationships_parent_company_id_fkey",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationships_parent_company_id_fkey",
   "d": "FOREIGN KEY (parent_company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationships.crm_company_relationships_child_company_id_fkey",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationships_child_company_id_fkey",
   "d": "FOREIGN KEY (child_company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0414_company_relationship_review",
  "kind": "cons",
  "key": "crm_company_relationships.crm_company_relationships_reviewed_by_fkey",
  "expected": {
   "t": "crm_company_relationships",
   "n": "crm_company_relationships_reviewed_by_fkey",
   "d": "FOREIGN KEY (reviewed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "tables",
  "key": "crm_work_ownership_reviews",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.task_id",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "task_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.requested_by",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "requested_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.proposed_assignee",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "proposed_assignee",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.reviewer_id",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "reviewer_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.expected_fence",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "expected_fence",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.reason",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.command_id",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.decision_reason",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "decision_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.decided_by",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "decided_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.decided_at",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "decided_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.id",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "id",
   "typ": "integer",
   "nn": true,
   "def": "65104274feab690f089a8ed320580d8d"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.state",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.created_at",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "columns",
  "key": "crm_work_ownership_reviews.version",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "idx",
  "key": "crm_work_ownership_reviews.crm_open_work_ownership_review",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_open_work_ownership_review",
   "d": "UNIQUE public.crm_work_ownership_reviews USING btree (task_id, requested_by) WHERE (state = ''pending''::text)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_reason_check",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_reason_check",
   "d": "CHECK (((length(TRIM(BOTH FROM reason)) >= 10) AND (length(TRIM(BOTH FROM reason)) <= 2000)))",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_state_check",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''declined''::text, ''resolved''::text, ''withdrawn''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_version_check",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_pkey",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_requested_by_command_id_key",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_requested_by_command_id_key",
   "d": "UNIQUE (requested_by, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_task_id_fkey",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_task_id_fkey",
   "d": "FOREIGN KEY (task_id) REFERENCES tasks(id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_requested_by_fkey",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_requested_by_fkey",
   "d": "FOREIGN KEY (requested_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_proposed_assignee_fkey",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_proposed_assignee_fkey",
   "d": "FOREIGN KEY (proposed_assignee) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_reviewer_id_fkey",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_reviewer_id_fkey",
   "d": "FOREIGN KEY (reviewer_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0415_work_ownership_review_requests",
  "kind": "cons",
  "key": "crm_work_ownership_reviews.crm_work_ownership_reviews_decided_by_fkey",
  "expected": {
   "t": "crm_work_ownership_reviews",
   "n": "crm_work_ownership_reviews_decided_by_fkey",
   "d": "FOREIGN KEY (decided_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "tables",
  "key": "crm_intake_accountability",
  "expected": {
   "t": "crm_intake_accountability",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.source_kind",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.source_id",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.next_action",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "next_action",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.owner_id",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "owner_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.escalation_owner_id",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "escalation_owner_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.response_due_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "response_due_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.responded_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "responded_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.waiting_reason",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "waiting_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.paused_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "paused_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.closed_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "closed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.updated_by",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "updated_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.updated_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.version",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.trashed_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "trashed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "columns",
  "key": "crm_intake_accountability.trashed_by",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "trashed_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_next_action_check",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_next_action_check",
   "d": "CHECK (((length(TRIM(BOTH FROM next_action)) >= 3) AND (length(TRIM(BOTH FROM next_action)) <= 1000)))",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_version_check",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_check",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_check",
   "d": "CHECK (((paused_at IS NULL) OR (length(TRIM(BOTH FROM waiting_reason)) >= 3)))",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_pkey",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_pkey",
   "d": "PRIMARY KEY (source_kind, source_id)",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_owner_id_fkey",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_owner_id_fkey",
   "d": "FOREIGN KEY (owner_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_escalation_owner_id_fkey",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_escalation_owner_id_fkey",
   "d": "FOREIGN KEY (escalation_owner_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_intake_accountability_updated_by_fkey",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_accountability_updated_by_fkey",
   "d": "FOREIGN KEY (updated_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0416_intake_accountability",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_closed_intake_trash",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_closed_intake_trash",
   "d": "CHECK ((((trashed_at IS NULL) AND (trashed_by IS NULL)) OR ((trashed_at IS NOT NULL) AND (trashed_by IS NOT NULL) AND (closed_at IS NOT NULL) AND (source_kind = ''forms''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "tables",
  "key": "crm_saved_view_grants",
  "expected": {
   "t": "crm_saved_view_grants",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "saved_filters.archived_at",
  "expected": {
   "t": "saved_filters",
   "n": "archived_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "saved_filters.version",
  "expected": {
   "t": "saved_filters",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "saved_filters.layout",
  "expected": {
   "t": "saved_filters",
   "n": "layout",
   "typ": "jsonb",
   "nn": true,
   "def": "4bb241b025c1610b72833fd7754df335"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "saved_filters.pinned",
  "expected": {
   "t": "saved_filters",
   "n": "pinned",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "crm_saved_view_grants.view_id",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "view_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "crm_saved_view_grants.member_id",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "member_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "crm_saved_view_grants.granted_by",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "granted_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "crm_saved_view_grants.revoked_at",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "columns",
  "key": "crm_saved_view_grants.created_at",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "cons",
  "key": "crm_saved_view_grants.crm_saved_view_grants_granted_by_fkey",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "crm_saved_view_grants_granted_by_fkey",
   "d": "FOREIGN KEY (granted_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "cons",
  "key": "crm_saved_view_grants.crm_saved_view_grants_member_id_fkey",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "crm_saved_view_grants_member_id_fkey",
   "d": "FOREIGN KEY (member_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "cons",
  "key": "crm_saved_view_grants.crm_saved_view_grants_pkey",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "crm_saved_view_grants_pkey",
   "d": "PRIMARY KEY (view_id, member_id)",
   "ok": true
  }
 },
 {
  "tag": "0417_saved_view_workspace",
  "kind": "cons",
  "key": "crm_saved_view_grants.crm_saved_view_grants_view_id_fkey",
  "expected": {
   "t": "crm_saved_view_grants",
   "n": "crm_saved_view_grants_view_id_fkey",
   "d": "FOREIGN KEY (view_id) REFERENCES saved_filters(id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "tables",
  "key": "crm_merchant_handoff_reviews",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "deals.opportunity_type",
  "expected": {
   "t": "deals",
   "n": "opportunity_type",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.deal_id",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.company_id",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "company_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.owner_id",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "owner_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.assigned_agent_id",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "assigned_agent_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.agent_disposition",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "agent_disposition",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.location_business_id",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "location_business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.account_evidence_ref",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "account_evidence_ref",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.reviewed_by",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "reviewed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.deal_version_snapshot",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "deal_version_snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.reviewed_at",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "reviewed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "columns",
  "key": "crm_merchant_handoff_reviews.version",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_agent_disposition_check",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_agent_disposition_check",
   "d": "CHECK ((agent_disposition = ANY (ARRAY[''assigned''::text, ''house_account''::text, ''not_applicable''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_pkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_pkey",
   "d": "PRIMARY KEY (deal_id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_deal_id_fkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_company_id_fkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_company_id_fkey",
   "d": "FOREIGN KEY (company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_owner_id_fkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_owner_id_fkey",
   "d": "FOREIGN KEY (owner_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_assigned_agent_id_fkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_assigned_agent_id_fkey",
   "d": "FOREIGN KEY (assigned_agent_id) REFERENCES agents(id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_location_business_id_fkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_location_business_id_fkey",
   "d": "FOREIGN KEY (location_business_id) REFERENCES businesses(id)",
   "ok": true
  }
 },
 {
  "tag": "0418_opportunity_identity_review",
  "kind": "cons",
  "key": "crm_merchant_handoff_reviews.crm_merchant_handoff_reviews_reviewed_by_fkey",
  "expected": {
   "t": "crm_merchant_handoff_reviews",
   "n": "crm_merchant_handoff_reviews_reviewed_by_fkey",
   "d": "FOREIGN KEY (reviewed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "tables",
  "key": "crm_records_commands",
  "expected": {
   "t": "crm_records_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "columns",
  "key": "crm_records_commands.actor_id",
  "expected": {
   "t": "crm_records_commands",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "columns",
  "key": "crm_records_commands.command_id",
  "expected": {
   "t": "crm_records_commands",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "columns",
  "key": "crm_records_commands.kind",
  "expected": {
   "t": "crm_records_commands",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "columns",
  "key": "crm_records_commands.fingerprint",
  "expected": {
   "t": "crm_records_commands",
   "n": "fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "columns",
  "key": "crm_records_commands.receipt",
  "expected": {
   "t": "crm_records_commands",
   "n": "receipt",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "columns",
  "key": "crm_records_commands.created_at",
  "expected": {
   "t": "crm_records_commands",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "idx",
  "key": "crm_records_commands.crm_records_commands_kind",
  "expected": {
   "t": "crm_records_commands",
   "n": "crm_records_commands_kind",
   "d": "public.crm_records_commands USING btree (kind, created_at)",
   "ok": true
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "cons",
  "key": "crm_records_commands.crm_records_commands_pkey",
  "expected": {
   "t": "crm_records_commands",
   "n": "crm_records_commands_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0419_records_command_receipts",
  "kind": "cons",
  "key": "crm_records_commands.crm_records_commands_actor_id_fkey",
  "expected": {
   "t": "crm_records_commands",
   "n": "crm_records_commands_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_accounts",
  "expected": {
   "t": "crm_communication_accounts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_receipts",
  "expected": {
   "t": "crm_communication_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_outbox",
  "expected": {
   "t": "crm_communication_outbox",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_reviews",
  "expected": {
   "t": "crm_communication_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_commands",
  "expected": {
   "t": "crm_communication_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_audit",
  "expected": {
   "t": "crm_communication_audit",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "tables",
  "key": "crm_communication_identity_links",
  "expected": {
   "t": "crm_communication_identity_links",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.source",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.account_id",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "account_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.owner_user_id",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "owner_user_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.direction",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "direction",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.cursor",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "cursor",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.cursor_expires_at",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "cursor_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.last_read_at",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "last_read_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.last_write_at",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "last_write_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.last_error",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.permissions",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "permissions",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.state",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "032cd0831e00bde5d89d95eeb9528422"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.excluded",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "excluded",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_accounts.version",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.source",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.account_id",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "account_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.provider_event_id",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "provider_event_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.provider_message_id",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "provider_message_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.native_thread_id",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "native_thread_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.kind",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.direction",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "direction",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.occurred_at",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.payload",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "payload",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.payload_hash",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.id",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_receipts.received_at",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "received_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_outbox.receipt_id",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "receipt_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_outbox.last_error",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_outbox.applied_at",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "applied_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_outbox.state",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_outbox.attempts",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_outbox.next_attempt_at",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "next_attempt_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.source",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.account_id",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "account_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.kind",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.record_key",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "record_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.reason",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.expected_version",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "expected_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.resolution",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "resolution",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.owner_id",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "owner_id",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.resolved_at",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "resolved_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.id",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.state",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "af19994de25f269ffc07429c5874d89e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.details",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "details",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.version",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_reviews.created_at",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_commands.actor_id",
  "expected": {
   "t": "crm_communication_commands",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_commands.command_id",
  "expected": {
   "t": "crm_communication_commands",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_commands.payload_hash",
  "expected": {
   "t": "crm_communication_commands",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_commands.result",
  "expected": {
   "t": "crm_communication_commands",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_commands.created_at",
  "expected": {
   "t": "crm_communication_commands",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.actor_id",
  "expected": {
   "t": "crm_communication_audit",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.command_id",
  "expected": {
   "t": "crm_communication_audit",
   "n": "command_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.action",
  "expected": {
   "t": "crm_communication_audit",
   "n": "action",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.source",
  "expected": {
   "t": "crm_communication_audit",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.account_id",
  "expected": {
   "t": "crm_communication_audit",
   "n": "account_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.before_state",
  "expected": {
   "t": "crm_communication_audit",
   "n": "before_state",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.after_state",
  "expected": {
   "t": "crm_communication_audit",
   "n": "after_state",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.id",
  "expected": {
   "t": "crm_communication_audit",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "3cd3566dd9c4dcee7c9eba1b3f2323c3"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_audit.created_at",
  "expected": {
   "t": "crm_communication_audit",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_identity_links.observation_id",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "observation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_identity_links.canonical_event_id",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "canonical_event_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_identity_links.reviewed_by",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "reviewed_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_identity_links.command_id",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "columns",
  "key": "crm_communication_identity_links.created_at",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "idx",
  "key": "crm_communication_outbox.crm_comm_outbox_ready",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "crm_comm_outbox_ready",
   "d": "public.crm_communication_outbox USING btree (next_attempt_at, receipt_id) WHERE (state = ANY (ARRAY[''pending''::text, ''failed''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "idx",
  "key": "crm_communication_reviews.crm_comm_review_open",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "crm_comm_review_open",
   "d": "UNIQUE public.crm_communication_reviews USING btree (source, account_id, kind, record_key) WHERE (state = ''open''::text)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_identity_links.crm_communication_identity_links_canonical_event_id_fkey",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "crm_communication_identity_links_canonical_event_id_fkey",
   "d": "FOREIGN KEY (canonical_event_id) REFERENCES communication_events(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_accounts.crm_communication_accounts_source_check",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "crm_communication_accounts_source_check",
   "d": "CHECK ((source = ANY (ARRAY[''gmail''::text, ''sales''::text, ''ghl''::text, ''site_chat''::text, ''form''::text, ''call''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_accounts.crm_communication_accounts_direction_check",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "crm_communication_accounts_direction_check",
   "d": "CHECK ((direction = ANY (ARRAY[''read''::text, ''write''::text, ''bidirectional''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_accounts.crm_communication_accounts_excluded_check",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "crm_communication_accounts_excluded_check",
   "d": "CHECK ((excluded >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_accounts.crm_communication_accounts_pkey",
  "expected": {
   "t": "crm_communication_accounts",
   "n": "crm_communication_accounts_pkey",
   "d": "PRIMARY KEY (source, account_id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_receipts.crm_communication_receipts_kind_check",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_communication_receipts_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''message''::text, ''form_activity''::text, ''internal_note''::text, ''delivery''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_receipts.crm_communication_receipts_direction_check",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_communication_receipts_direction_check",
   "d": "CHECK ((direction = ANY (ARRAY[''inbound''::text, ''outbound''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_receipts.crm_communication_receipts_pkey",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_communication_receipts_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_receipts.crm_communication_receipts_source_account_id_provider_event_key",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_communication_receipts_source_account_id_provider_event_key",
   "d": "UNIQUE (source, account_id, provider_event_id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_receipts.crm_communication_receipts_source_account_id_fkey",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_communication_receipts_source_account_id_fkey",
   "d": "FOREIGN KEY (source, account_id) REFERENCES crm_communication_accounts(source, account_id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_outbox.crm_communication_outbox_state_check",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "crm_communication_outbox_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''applied''::text, ''failed''::text, ''dead_letter''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_outbox.crm_communication_outbox_pkey",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "crm_communication_outbox_pkey",
   "d": "PRIMARY KEY (receipt_id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_outbox.crm_communication_outbox_receipt_id_fkey",
  "expected": {
   "t": "crm_communication_outbox",
   "n": "crm_communication_outbox_receipt_id_fkey",
   "d": "FOREIGN KEY (receipt_id) REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_reviews.crm_communication_reviews_kind_check",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "crm_communication_reviews_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''identity''::text, ''field_conflict''::text, ''repair''::text, ''uncertain_send''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_reviews.crm_communication_reviews_state_check",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "crm_communication_reviews_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''open''::text, ''resolved''::text, ''archived''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_reviews.crm_communication_reviews_pkey",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "crm_communication_reviews_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_reviews.crm_communication_reviews_source_account_id_fkey",
  "expected": {
   "t": "crm_communication_reviews",
   "n": "crm_communication_reviews_source_account_id_fkey",
   "d": "FOREIGN KEY (source, account_id) REFERENCES crm_communication_accounts(source, account_id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_commands.crm_communication_commands_pkey",
  "expected": {
   "t": "crm_communication_commands",
   "n": "crm_communication_commands_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_audit.crm_communication_audit_pkey",
  "expected": {
   "t": "crm_communication_audit",
   "n": "crm_communication_audit_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_identity_links.crm_communication_identity_links_pkey",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "crm_communication_identity_links_pkey",
   "d": "PRIMARY KEY (observation_id)",
   "ok": true
  }
 },
 {
  "tag": "0420_communications_recovery",
  "kind": "cons",
  "key": "crm_communication_identity_links.crm_communication_identity_links_observation_id_fkey",
  "expected": {
   "t": "crm_communication_identity_links",
   "n": "crm_communication_identity_links_observation_id_fkey",
   "d": "FOREIGN KEY (observation_id) REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "tables",
  "key": "crm_campaign_future_revisions",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.actor_id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.command_id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.payload_hash",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.parent_version_id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "parent_version_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.package_version_id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "package_version_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.campaign_id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "campaign_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.sequence_id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "sequence_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.id",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.created_at",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.setup",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "setup",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "cons",
  "key": "crm_campaign_future_revisions.crm_campaign_future_revisions_pkey",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "crm_campaign_future_revisions_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "cons",
  "key": "crm_campaign_future_revisions.crm_campaign_future_revisions_actor_id_command_id_key",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "crm_campaign_future_revisions_actor_id_command_id_key",
   "d": "UNIQUE (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "cons",
  "key": "crm_campaign_future_revisions.crm_campaign_future_revisions_parent_version_id_fkey",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "crm_campaign_future_revisions_parent_version_id_fkey",
   "d": "FOREIGN KEY (parent_version_id) REFERENCES sfp_campaign_package_versions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "cons",
  "key": "crm_campaign_future_revisions.crm_campaign_future_revisions_package_version_id_fkey",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "crm_campaign_future_revisions_package_version_id_fkey",
   "d": "FOREIGN KEY (package_version_id) REFERENCES sfp_campaign_package_versions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "cons",
  "key": "crm_campaign_future_revisions.crm_campaign_future_revisions_campaign_id_fkey",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "crm_campaign_future_revisions_campaign_id_fkey",
   "d": "FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0421_campaign_future_revisions",
  "kind": "cons",
  "key": "crm_campaign_future_revisions.crm_campaign_future_revisions_sequence_id_fkey",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "crm_campaign_future_revisions_sequence_id_fkey",
   "d": "FOREIGN KEY (sequence_id) REFERENCES follow_up_sequences(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "tables",
  "key": "crm_communication_upkeep_policy",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "tables",
  "key": "crm_communication_upkeep_receipts",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_policy.source",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_policy.account_id",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "account_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_policy.field",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "field",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_policy.enabled",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "enabled",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.command_id",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.receipt_id",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "receipt_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.contact_id",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.before_state",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "before_state",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.after_state",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "after_state",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.source_version",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "source_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.state",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.actor_id",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.undone_at",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "undone_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "columns",
  "key": "crm_communication_upkeep_receipts.created_at",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_policy.crm_communication_upkeep_policy_field_check",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "crm_communication_upkeep_policy_field_check",
   "d": "CHECK ((field = ''last_contacted_at''::text))",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_policy.crm_communication_upkeep_policy_pkey",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "crm_communication_upkeep_policy_pkey",
   "d": "PRIMARY KEY (source, account_id, field)",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_policy.crm_communication_upkeep_policy_source_account_id_fkey",
  "expected": {
   "t": "crm_communication_upkeep_policy",
   "n": "crm_communication_upkeep_policy_source_account_id_fkey",
   "d": "FOREIGN KEY (source, account_id) REFERENCES crm_communication_accounts(source, account_id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_receipts.crm_communication_upkeep_receipts_state_check",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "crm_communication_upkeep_receipts_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''applied''::text, ''undone''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_receipts.crm_communication_upkeep_receipts_pkey",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "crm_communication_upkeep_receipts_pkey",
   "d": "PRIMARY KEY (command_id)",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_receipts.crm_communication_upkeep_receipts_receipt_id_fkey",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "crm_communication_upkeep_receipts_receipt_id_fkey",
   "d": "FOREIGN KEY (receipt_id) REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0422_communication_upkeep",
  "kind": "cons",
  "key": "crm_communication_upkeep_receipts.crm_communication_upkeep_receipts_contact_id_fkey",
  "expected": {
   "t": "crm_communication_upkeep_receipts",
   "n": "crm_communication_upkeep_receipts_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "tables",
  "key": "crm_portal_replies",
  "expected": {
   "t": "crm_portal_replies",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "tables",
  "key": "crm_service_actions",
  "expected": {
   "t": "crm_service_actions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "tables",
  "key": "crm_merchant_milestones",
  "expected": {
   "t": "crm_merchant_milestones",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.ticket_id",
  "expected": {
   "t": "crm_portal_replies",
   "n": "ticket_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.author_id",
  "expected": {
   "t": "crm_portal_replies",
   "n": "author_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.command_id",
  "expected": {
   "t": "crm_portal_replies",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.content",
  "expected": {
   "t": "crm_portal_replies",
   "n": "content",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.audience",
  "expected": {
   "t": "crm_portal_replies",
   "n": "audience",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.id",
  "expected": {
   "t": "crm_portal_replies",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "1ec058657e010e7fb1c4e510115e912e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_portal_replies.created_at",
  "expected": {
   "t": "crm_portal_replies",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_service_actions.ticket_id",
  "expected": {
   "t": "crm_service_actions",
   "n": "ticket_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_service_actions.next_action",
  "expected": {
   "t": "crm_service_actions",
   "n": "next_action",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_service_actions.updated_by",
  "expected": {
   "t": "crm_service_actions",
   "n": "updated_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_service_actions.waiting_on_merchant",
  "expected": {
   "t": "crm_service_actions",
   "n": "waiting_on_merchant",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_service_actions.version",
  "expected": {
   "t": "crm_service_actions",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_service_actions.updated_at",
  "expected": {
   "t": "crm_service_actions",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.profile_id",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "profile_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.milestone",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "milestone",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.equipment",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "equipment",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.tracking",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "tracking",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.contact_name",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "contact_name",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.contact_email",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "contact_email",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.updated_by",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "updated_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.version",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "columns",
  "key": "crm_merchant_milestones.updated_at",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "idx",
  "key": "crm_portal_replies.crm_portal_reply_thread",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_reply_thread",
   "d": "public.crm_portal_replies USING btree (ticket_id, id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_portal_replies.crm_portal_replies_content_check",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_replies_content_check",
   "d": "CHECK (((length(TRIM(BOTH FROM content)) >= 1) AND (length(TRIM(BOTH FROM content)) <= 5000)))",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_portal_replies.crm_portal_replies_audience_check",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_replies_audience_check",
   "d": "CHECK ((audience = ''merchant''::text))",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_portal_replies.crm_portal_replies_pkey",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_replies_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_portal_replies.crm_portal_replies_author_id_command_id_key",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_replies_author_id_command_id_key",
   "d": "UNIQUE (author_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_portal_replies.crm_portal_replies_ticket_id_fkey",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_replies_ticket_id_fkey",
   "d": "FOREIGN KEY (ticket_id) REFERENCES tickets(id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_portal_replies.crm_portal_replies_author_id_fkey",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_portal_replies_author_id_fkey",
   "d": "FOREIGN KEY (author_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_service_actions.crm_service_actions_pkey",
  "expected": {
   "t": "crm_service_actions",
   "n": "crm_service_actions_pkey",
   "d": "PRIMARY KEY (ticket_id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_service_actions.crm_service_actions_ticket_id_fkey",
  "expected": {
   "t": "crm_service_actions",
   "n": "crm_service_actions_ticket_id_fkey",
   "d": "FOREIGN KEY (ticket_id) REFERENCES tickets(id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_service_actions.crm_service_actions_updated_by_fkey",
  "expected": {
   "t": "crm_service_actions",
   "n": "crm_service_actions_updated_by_fkey",
   "d": "FOREIGN KEY (updated_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_merchant_milestones.crm_merchant_milestones_pkey",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "crm_merchant_milestones_pkey",
   "d": "PRIMARY KEY (profile_id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_merchant_milestones.crm_merchant_milestones_profile_id_fkey",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "crm_merchant_milestones_profile_id_fkey",
   "d": "FOREIGN KEY (profile_id) REFERENCES merchant_profiles(id)",
   "ok": true
  }
 },
 {
  "tag": "0430_operations_service",
  "kind": "cons",
  "key": "crm_merchant_milestones.crm_merchant_milestones_updated_by_fkey",
  "expected": {
   "t": "crm_merchant_milestones",
   "n": "crm_merchant_milestones_updated_by_fkey",
   "d": "FOREIGN KEY (updated_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "tables",
  "key": "crm_movement_coverage",
  "expected": {
   "t": "crm_movement_coverage",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "tables",
  "key": "crm_report_requests",
  "expected": {
   "t": "crm_report_requests",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "tables",
  "key": "crm_deal_movements",
  "expected": {
   "t": "crm_deal_movements",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "tables",
  "key": "crm_movement_baseline_progress",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_movement_coverage.started_at",
  "expected": {
   "t": "crm_movement_coverage",
   "n": "started_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_movement_coverage.singleton",
  "expected": {
   "t": "crm_movement_coverage",
   "n": "singleton",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_deal_movements.deal_id",
  "expected": {
   "t": "crm_deal_movements",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_deal_movements.event_kind",
  "expected": {
   "t": "crm_deal_movements",
   "n": "event_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_deal_movements.before_state",
  "expected": {
   "t": "crm_deal_movements",
   "n": "before_state",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_deal_movements.after_state",
  "expected": {
   "t": "crm_deal_movements",
   "n": "after_state",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_deal_movements.id",
  "expected": {
   "t": "crm_deal_movements",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "1e439d4d3c8a7c34a5af9a4648489c77"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_deal_movements.recorded_at",
  "expected": {
   "t": "crm_deal_movements",
   "n": "recorded_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.id",
  "expected": {
   "t": "crm_report_requests",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.user_id",
  "expected": {
   "t": "crm_report_requests",
   "n": "user_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.account_version",
  "expected": {
   "t": "crm_report_requests",
   "n": "account_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.definition",
  "expected": {
   "t": "crm_report_requests",
   "n": "definition",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.cadence",
  "expected": {
   "t": "crm_report_requests",
   "n": "cadence",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.delivery",
  "expected": {
   "t": "crm_report_requests",
   "n": "delivery",
   "typ": "text",
   "nn": true,
   "def": "2df86b2856b57edee256864291f16898"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.created_at",
  "expected": {
   "t": "crm_report_requests",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_movement_baseline_progress.high_water",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "n": "high_water",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_movement_baseline_progress.singleton",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "n": "singleton",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_movement_baseline_progress.last_id",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "n": "last_id",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_movement_baseline_progress.complete",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "n": "complete",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "columns",
  "key": "crm_report_requests.paused_at",
  "expected": {
   "t": "crm_report_requests",
   "n": "paused_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "idx",
  "key": "crm_deal_movements.crm_deal_movement_rebuild",
  "expected": {
   "t": "crm_deal_movements",
   "n": "crm_deal_movement_rebuild",
   "d": "public.crm_deal_movements USING btree (deal_id, recorded_at, id)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_movement_coverage.crm_movement_coverage_singleton_check",
  "expected": {
   "t": "crm_movement_coverage",
   "n": "crm_movement_coverage_singleton_check",
   "d": "CHECK (singleton)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_movement_coverage.crm_movement_coverage_pkey",
  "expected": {
   "t": "crm_movement_coverage",
   "n": "crm_movement_coverage_pkey",
   "d": "PRIMARY KEY (singleton)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_deal_movements.crm_deal_movements_event_kind_check",
  "expected": {
   "t": "crm_deal_movements",
   "n": "crm_deal_movements_event_kind_check",
   "d": "CHECK ((event_kind = ANY (ARRAY[''baseline''::text, ''created''::text, ''changed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_deal_movements.crm_deal_movements_pkey",
  "expected": {
   "t": "crm_deal_movements",
   "n": "crm_deal_movements_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_deal_movements.crm_deal_movements_deal_id_fkey",
  "expected": {
   "t": "crm_deal_movements",
   "n": "crm_deal_movements_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_report_requests.crm_report_requests_cadence_check",
  "expected": {
   "t": "crm_report_requests",
   "n": "crm_report_requests_cadence_check",
   "d": "CHECK ((cadence = ANY (ARRAY[''once''::text, ''daily''::text, ''weekly''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_report_requests.crm_report_requests_delivery_check",
  "expected": {
   "t": "crm_report_requests",
   "n": "crm_report_requests_delivery_check",
   "d": "CHECK ((delivery = ''in_app''::text))",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_report_requests.crm_report_requests_pkey",
  "expected": {
   "t": "crm_report_requests",
   "n": "crm_report_requests_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_report_requests.crm_report_requests_user_id_fkey",
  "expected": {
   "t": "crm_report_requests",
   "n": "crm_report_requests_user_id_fkey",
   "d": "FOREIGN KEY (user_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_movement_baseline_progress.crm_movement_baseline_progress_singleton_check",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "n": "crm_movement_baseline_progress_singleton_check",
   "d": "CHECK (singleton)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "cons",
  "key": "crm_movement_baseline_progress.crm_movement_baseline_progress_pkey",
  "expected": {
   "t": "crm_movement_baseline_progress",
   "n": "crm_movement_baseline_progress_pkey",
   "d": "PRIMARY KEY (singleton)",
   "ok": true
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "func",
  "key": "crm_capture_deal_movement().crm_capture_deal_movement",
  "expected": {
   "n": "crm_capture_deal_movement",
   "t": "crm_capture_deal_movement()",
   "d": "6c06ae8cc08f1b1782f278636f844aaa"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "func",
  "key": "crm_keep_operations_evidence().crm_keep_operations_evidence",
  "expected": {
   "n": "crm_keep_operations_evidence",
   "t": "crm_keep_operations_evidence()",
   "d": "1873e26f6f91fcc7adb6b8fcf5c6bbce"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "func",
  "key": "crm_protect_movement_baseline_deletion().crm_protect_movement_baseline_deletion",
  "expected": {
   "n": "crm_protect_movement_baseline_deletion",
   "t": "crm_protect_movement_baseline_deletion()",
   "d": "884b7492a68b08d548f323ce4406d3a3"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "trig",
  "key": "deals.crm_capture_deal_movement",
  "expected": {
   "t": "deals",
   "n": "crm_capture_deal_movement",
   "d": "CREATE TRIGGER crm_capture_deal_movement AFTER INSERT OR UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION crm_capture_deal_movement()",
   "ok": "O"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "trig",
  "key": "crm_deal_movements.crm_keep_movement",
  "expected": {
   "t": "crm_deal_movements",
   "n": "crm_keep_movement",
   "d": "CREATE TRIGGER crm_keep_movement BEFORE DELETE OR UPDATE ON public.crm_deal_movements FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0431_department_movement",
  "kind": "trig",
  "key": "deals.crm_protect_movement_baseline_deletion",
  "expected": {
   "t": "deals",
   "n": "crm_protect_movement_baseline_deletion",
   "d": "CREATE TRIGGER crm_protect_movement_baseline_deletion BEFORE DELETE ON public.deals FOR EACH ROW EXECUTE FUNCTION crm_protect_movement_baseline_deletion()",
   "ok": "O"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "tables",
  "key": "crm_finance_batches",
  "expected": {
   "t": "crm_finance_batches",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "tables",
  "key": "crm_finance_lines",
  "expected": {
   "t": "crm_finance_lines",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "tables",
  "key": "crm_finance_reviews",
  "expected": {
   "t": "crm_finance_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "tables",
  "key": "crm_attribution_touches",
  "expected": {
   "t": "crm_attribution_touches",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_batches.id",
  "expected": {
   "t": "crm_finance_batches",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_batches.source",
  "expected": {
   "t": "crm_finance_batches",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_batches.period",
  "expected": {
   "t": "crm_finance_batches",
   "n": "period",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_batches.currency",
  "expected": {
   "t": "crm_finance_batches",
   "n": "currency",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_batches.created_by",
  "expected": {
   "t": "crm_finance_batches",
   "n": "created_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_batches.created_at",
  "expected": {
   "t": "crm_finance_batches",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.batch_id",
  "expected": {
   "t": "crm_finance_lines",
   "n": "batch_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.source_key",
  "expected": {
   "t": "crm_finance_lines",
   "n": "source_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.revision",
  "expected": {
   "t": "crm_finance_lines",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.mid",
  "expected": {
   "t": "crm_finance_lines",
   "n": "mid",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.amount_cents",
  "expected": {
   "t": "crm_finance_lines",
   "n": "amount_cents",
   "typ": "bigint",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.id",
  "expected": {
   "t": "crm_finance_lines",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "48bdcef43e023f3f52f97e4837556bc1"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.replaces_id",
  "expected": {
   "t": "crm_finance_lines",
   "n": "replaces_id",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_lines.created_at",
  "expected": {
   "t": "crm_finance_lines",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_reviews.line_id",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "line_id",
   "typ": "bigint",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_reviews.contact_id",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "contact_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_reviews.company_id",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "company_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_reviews.deal_id",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "deal_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_reviews.reviewed_by",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "reviewed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_finance_reviews.reviewed_at",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "reviewed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.deal_id",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "deal_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.source_key",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "source_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.source",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.campaign",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "campaign",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.touched_at",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "touched_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.created_by",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "created_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.id",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "2f099961fb8b21a622b475b269a9f8bb"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "columns",
  "key": "crm_attribution_touches.created_at",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_attribution_touches.crm_attribution_touches_pkey",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "crm_attribution_touches_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_attribution_touches.crm_attribution_touches_source_key_key",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "crm_attribution_touches_source_key_key",
   "d": "UNIQUE (source_key)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_attribution_touches.crm_attribution_touches_deal_id_fkey",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "crm_attribution_touches_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_attribution_touches.crm_attribution_touches_created_by_fkey",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "crm_attribution_touches_created_by_fkey",
   "d": "FOREIGN KEY (created_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_batches.crm_finance_batches_period_check",
  "expected": {
   "t": "crm_finance_batches",
   "n": "crm_finance_batches_period_check",
   "d": "CHECK ((period ~ ''^20[0-9]{2}-(0[1-9]|1[0-2])$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_batches.crm_finance_batches_currency_check",
  "expected": {
   "t": "crm_finance_batches",
   "n": "crm_finance_batches_currency_check",
   "d": "CHECK ((currency = ANY (ARRAY[''USD''::text, ''CAD''::text, ''EUR''::text, ''GBP''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_batches.crm_finance_batches_pkey",
  "expected": {
   "t": "crm_finance_batches",
   "n": "crm_finance_batches_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_batches.crm_finance_batches_source_period_currency_id_key",
  "expected": {
   "t": "crm_finance_batches",
   "n": "crm_finance_batches_source_period_currency_id_key",
   "d": "UNIQUE (source, period, currency, id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_batches.crm_finance_batches_created_by_fkey",
  "expected": {
   "t": "crm_finance_batches",
   "n": "crm_finance_batches_created_by_fkey",
   "d": "FOREIGN KEY (created_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_lines.crm_finance_lines_revision_check",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_finance_lines_revision_check",
   "d": "CHECK ((revision > 0))",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_lines.crm_finance_lines_pkey",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_finance_lines_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_lines.crm_finance_lines_batch_id_source_key_key",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_finance_lines_batch_id_source_key_key",
   "d": "UNIQUE (batch_id, source_key)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_lines.crm_finance_lines_replaces_id_key",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_finance_lines_replaces_id_key",
   "d": "UNIQUE (replaces_id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_lines.crm_finance_lines_batch_id_fkey",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_finance_lines_batch_id_fkey",
   "d": "FOREIGN KEY (batch_id) REFERENCES crm_finance_batches(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_lines.crm_finance_lines_replaces_id_fkey",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_finance_lines_replaces_id_fkey",
   "d": "FOREIGN KEY (replaces_id) REFERENCES crm_finance_lines(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_reviews.crm_finance_reviews_pkey",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_finance_reviews_pkey",
   "d": "PRIMARY KEY (line_id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_reviews.crm_finance_reviews_line_id_fkey",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_finance_reviews_line_id_fkey",
   "d": "FOREIGN KEY (line_id) REFERENCES crm_finance_lines(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_reviews.crm_finance_reviews_contact_id_fkey",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_finance_reviews_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_reviews.crm_finance_reviews_company_id_fkey",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_finance_reviews_company_id_fkey",
   "d": "FOREIGN KEY (company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_reviews.crm_finance_reviews_deal_id_fkey",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_finance_reviews_deal_id_fkey",
   "d": "FOREIGN KEY (deal_id) REFERENCES deals(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "cons",
  "key": "crm_finance_reviews.crm_finance_reviews_reviewed_by_fkey",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_finance_reviews_reviewed_by_fkey",
   "d": "FOREIGN KEY (reviewed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "trig",
  "key": "crm_finance_lines.crm_keep_finance_line",
  "expected": {
   "t": "crm_finance_lines",
   "n": "crm_keep_finance_line",
   "d": "CREATE TRIGGER crm_keep_finance_line BEFORE DELETE OR UPDATE ON public.crm_finance_lines FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "trig",
  "key": "crm_finance_reviews.crm_keep_finance_review",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_keep_finance_review",
   "d": "CREATE TRIGGER crm_keep_finance_review BEFORE DELETE OR UPDATE ON public.crm_finance_reviews FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0432_finance_review",
  "kind": "trig",
  "key": "crm_attribution_touches.crm_keep_attribution",
  "expected": {
   "t": "crm_attribution_touches",
   "n": "crm_keep_attribution",
   "d": "CREATE TRIGGER crm_keep_attribution BEFORE DELETE OR UPDATE ON public.crm_attribution_touches FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "tables",
  "key": "crm_staff_directory",
  "expected": {
   "t": "crm_staff_directory",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "tables",
  "key": "crm_operations_receipts",
  "expected": {
   "t": "crm_operations_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_staff_directory.user_id",
  "expected": {
   "t": "crm_staff_directory",
   "n": "user_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_staff_directory.team",
  "expected": {
   "t": "crm_staff_directory",
   "n": "team",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_staff_directory.updated_by",
  "expected": {
   "t": "crm_staff_directory",
   "n": "updated_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_staff_directory.is_test",
  "expected": {
   "t": "crm_staff_directory",
   "n": "is_test",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_staff_directory.updated_at",
  "expected": {
   "t": "crm_staff_directory",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_operations_receipts.actor_id",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_operations_receipts.command_id",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_operations_receipts.fingerprint",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "fingerprint",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_operations_receipts.receipt",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "receipt",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "columns",
  "key": "crm_operations_receipts.created_at",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "cons",
  "key": "crm_staff_directory.crm_staff_directory_pkey",
  "expected": {
   "t": "crm_staff_directory",
   "n": "crm_staff_directory_pkey",
   "d": "PRIMARY KEY (user_id)",
   "ok": true
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "cons",
  "key": "crm_staff_directory.crm_staff_directory_user_id_fkey",
  "expected": {
   "t": "crm_staff_directory",
   "n": "crm_staff_directory_user_id_fkey",
   "d": "FOREIGN KEY (user_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "cons",
  "key": "crm_staff_directory.crm_staff_directory_updated_by_fkey",
  "expected": {
   "t": "crm_staff_directory",
   "n": "crm_staff_directory_updated_by_fkey",
   "d": "FOREIGN KEY (updated_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "cons",
  "key": "crm_operations_receipts.crm_operations_receipts_pkey",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "crm_operations_receipts_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0433_operations_admin",
  "kind": "cons",
  "key": "crm_operations_receipts.crm_operations_receipts_actor_id_fkey",
  "expected": {
   "t": "crm_operations_receipts",
   "n": "crm_operations_receipts_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "tables",
  "key": "crm_recovery_state",
  "expected": {
   "t": "crm_recovery_state",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "tables",
  "key": "crm_frozen_selections",
  "expected": {
   "t": "crm_frozen_selections",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_recovery_state.kind",
  "expected": {
   "t": "crm_recovery_state",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_recovery_state.record_id",
  "expected": {
   "t": "crm_recovery_state",
   "n": "record_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_recovery_state.state",
  "expected": {
   "t": "crm_recovery_state",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_recovery_state.changed_by",
  "expected": {
   "t": "crm_recovery_state",
   "n": "changed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_recovery_state.changed_at",
  "expected": {
   "t": "crm_recovery_state",
   "n": "changed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.id",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.actor_id",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "actor_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.account_version",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "account_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.kind",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.operation",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "operation",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.filter_snapshot",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "filter_snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.selection",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "selection",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.expires_at",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "dae782846028bc8168db98a8dd4b9193"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "columns",
  "key": "crm_frozen_selections.created_at",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_recovery_state.crm_recovery_state_kind_check",
  "expected": {
   "t": "crm_recovery_state",
   "n": "crm_recovery_state_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''contact''::text, ''deal''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_recovery_state.crm_recovery_state_state_check",
  "expected": {
   "t": "crm_recovery_state",
   "n": "crm_recovery_state_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''archive''::text, ''trash''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_recovery_state.crm_recovery_state_pkey",
  "expected": {
   "t": "crm_recovery_state",
   "n": "crm_recovery_state_pkey",
   "d": "PRIMARY KEY (kind, record_id)",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_recovery_state.crm_recovery_state_changed_by_fkey",
  "expected": {
   "t": "crm_recovery_state",
   "n": "crm_recovery_state_changed_by_fkey",
   "d": "FOREIGN KEY (changed_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_frozen_selections.crm_frozen_selections_kind_check",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "crm_frozen_selections_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''contact''::text, ''deal''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_frozen_selections.crm_frozen_selections_operation_check",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "crm_frozen_selections_operation_check",
   "d": "CHECK ((operation = ANY (ARRAY[''archive''::text, ''trash''::text, ''restore''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_frozen_selections.crm_frozen_selections_pkey",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "crm_frozen_selections_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0434_operations_recovery",
  "kind": "cons",
  "key": "crm_frozen_selections.crm_frozen_selections_actor_id_fkey",
  "expected": {
   "t": "crm_frozen_selections",
   "n": "crm_frozen_selections_actor_id_fkey",
   "d": "FOREIGN KEY (actor_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "tables",
  "key": "crm_partner_workspace_links",
  "expected": {
   "t": "crm_partner_workspace_links",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.org_id",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "org_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.partner_id",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "partner_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.company_id",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "company_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.linked_by",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "linked_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.linked_at",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "linked_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.portal_visible",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "portal_visible",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "columns",
  "key": "crm_partner_workspace_links.version",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_version_check",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_pkey",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_pkey",
   "d": "PRIMARY KEY (org_id, partner_id)",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_partner_id_key",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_partner_id_key",
   "d": "UNIQUE (partner_id)",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_org_id_fkey",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_org_id_fkey",
   "d": "FOREIGN KEY (org_id) REFERENCES partner_organizations(id)",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_partner_id_fkey",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_partner_id_fkey",
   "d": "FOREIGN KEY (partner_id) REFERENCES partners(id)",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_company_id_fkey",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_company_id_fkey",
   "d": "FOREIGN KEY (company_id) REFERENCES companies(id)",
   "ok": true
  }
 },
 {
  "tag": "0435_partner_workspace",
  "kind": "cons",
  "key": "crm_partner_workspace_links.crm_partner_workspace_links_linked_by_fkey",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "crm_partner_workspace_links_linked_by_fkey",
   "d": "FOREIGN KEY (linked_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0423_native_communication_recovery",
  "kind": "idx",
  "key": "crm_communication_receipts.crm_comm_receipt_native_message",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_comm_receipt_native_message",
   "d": "public.crm_communication_receipts USING btree (source, account_id, provider_message_id)",
   "ok": true
  }
 },
 {
  "tag": "0423_native_communication_recovery",
  "kind": "func",
  "key": "crm_project_local_receipt(uuid).crm_project_local_receipt",
  "expected": {
   "n": "crm_project_local_receipt",
   "t": "crm_project_local_receipt(uuid)",
   "d": "fd956a66ccfe9599471137bc7321b47c"
  }
 },
 {
  "tag": "0423_native_communication_recovery",
  "kind": "func",
  "key": "crm_capture_native_communication().crm_capture_native_communication",
  "expected": {
   "n": "crm_capture_native_communication",
   "t": "crm_capture_native_communication()",
   "d": "23fcfc3aedf59b564e79ef74e8808068"
  }
 },
 {
  "tag": "0423_native_communication_recovery",
  "kind": "trig",
  "key": "website_inbound_evidence.crm_capture_gmail_evidence",
  "expected": {
   "t": "website_inbound_evidence",
   "n": "crm_capture_gmail_evidence",
   "d": "CREATE TRIGGER crm_capture_gmail_evidence AFTER INSERT ON public.website_inbound_evidence FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication()",
   "ok": "O"
  }
 },
 {
  "tag": "0423_native_communication_recovery",
  "kind": "trig",
  "key": "ghl_provider_event_receipts.crm_capture_ghl_receipt",
  "expected": {
   "t": "ghl_provider_event_receipts",
   "n": "crm_capture_ghl_receipt",
   "d": "CREATE TRIGGER crm_capture_ghl_receipt AFTER INSERT ON public.ghl_provider_event_receipts FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication()",
   "ok": "O"
  }
 },
 {
  "tag": "0423_native_communication_recovery",
  "kind": "trig",
  "key": "communication_events.crm_capture_communication_event",
  "expected": {
   "t": "communication_events",
   "n": "crm_capture_communication_event",
   "d": "CREATE TRIGGER crm_capture_communication_event AFTER INSERT OR UPDATE ON public.communication_events FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication()",
   "ok": "O"
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "tables",
  "key": "crm_report_periods",
  "expected": {
   "t": "crm_report_periods",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "columns",
  "key": "crm_report_requests.paused_at",
  "expected": {
   "t": "crm_report_requests",
   "n": "paused_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "columns",
  "key": "crm_report_periods.request_id",
  "expected": {
   "t": "crm_report_periods",
   "n": "request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "columns",
  "key": "crm_report_periods.opening",
  "expected": {
   "t": "crm_report_periods",
   "n": "opening",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "columns",
  "key": "crm_report_periods.closing",
  "expected": {
   "t": "crm_report_periods",
   "n": "closing",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "columns",
  "key": "crm_report_periods.generated_at",
  "expected": {
   "t": "crm_report_periods",
   "n": "generated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "idx",
  "key": "crm_report_requests.crm_report_owner",
  "expected": {
   "t": "crm_report_requests",
   "n": "crm_report_owner",
   "d": "public.crm_report_requests USING btree (user_id, account_version, created_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "cons",
  "key": "crm_report_periods.crm_report_periods_check",
  "expected": {
   "t": "crm_report_periods",
   "n": "crm_report_periods_check",
   "d": "CHECK ((opening < closing))",
   "ok": true
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "cons",
  "key": "crm_report_periods.crm_report_periods_pkey",
  "expected": {
   "t": "crm_report_periods",
   "n": "crm_report_periods_pkey",
   "d": "PRIMARY KEY (request_id, closing)",
   "ok": true
  }
 },
 {
  "tag": "0440_scoped_report_periods",
  "kind": "cons",
  "key": "crm_report_periods.crm_report_periods_request_id_fkey",
  "expected": {
   "t": "crm_report_periods",
   "n": "crm_report_periods_request_id_fkey",
   "d": "FOREIGN KEY (request_id) REFERENCES crm_report_requests(id)",
   "ok": true
  }
 },
 {
  "tag": "0436_recovery_restore_state",
  "kind": "func",
  "key": "crm_clear_restored_recovery_state().crm_clear_restored_recovery_state",
  "expected": {
   "n": "crm_clear_restored_recovery_state",
   "t": "crm_clear_restored_recovery_state()",
   "d": "5132c084bb568293ca1a03e44594c938"
  }
 },
 {
  "tag": "0436_recovery_restore_state",
  "kind": "trig",
  "key": "contacts.crm_clear_restored_contact_state",
  "expected": {
   "t": "contacts",
   "n": "crm_clear_restored_contact_state",
   "d": "CREATE TRIGGER crm_clear_restored_contact_state AFTER UPDATE OF archived_at ON public.contacts FOR EACH ROW WHEN (((old.archived_at IS NOT NULL) AND (new.archived_at IS NULL))) EXECUTE FUNCTION crm_clear_restored_recovery_state()",
   "ok": "O"
  }
 },
 {
  "tag": "0436_recovery_restore_state",
  "kind": "trig",
  "key": "deals.crm_clear_restored_deal_state",
  "expected": {
   "t": "deals",
   "n": "crm_clear_restored_deal_state",
   "d": "CREATE TRIGGER crm_clear_restored_deal_state AFTER UPDATE OF archived_at ON public.deals FOR EACH ROW WHEN (((old.archived_at IS NOT NULL) AND (new.archived_at IS NULL))) EXECUTE FUNCTION crm_clear_restored_recovery_state()",
   "ok": "O"
  }
 },
 {
  "tag": "0437_service_reply_documents",
  "kind": "tables",
  "key": "crm_service_reply_documents",
  "expected": {
   "t": "crm_service_reply_documents",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0437_service_reply_documents",
  "kind": "columns",
  "key": "crm_service_reply_documents.reply_id",
  "expected": {
   "t": "crm_service_reply_documents",
   "n": "reply_id",
   "typ": "bigint",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0437_service_reply_documents",
  "kind": "columns",
  "key": "crm_service_reply_documents.document_id",
  "expected": {
   "t": "crm_service_reply_documents",
   "n": "document_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0437_service_reply_documents",
  "kind": "cons",
  "key": "crm_service_reply_documents.crm_service_reply_documents_pkey",
  "expected": {
   "t": "crm_service_reply_documents",
   "n": "crm_service_reply_documents_pkey",
   "d": "PRIMARY KEY (reply_id, document_id)",
   "ok": true
  }
 },
 {
  "tag": "0437_service_reply_documents",
  "kind": "cons",
  "key": "crm_service_reply_documents.crm_service_reply_documents_reply_id_fkey",
  "expected": {
   "t": "crm_service_reply_documents",
   "n": "crm_service_reply_documents_reply_id_fkey",
   "d": "FOREIGN KEY (reply_id) REFERENCES crm_portal_replies(id)",
   "ok": true
  }
 },
 {
  "tag": "0437_service_reply_documents",
  "kind": "cons",
  "key": "crm_service_reply_documents.crm_service_reply_documents_document_id_fkey",
  "expected": {
   "t": "crm_service_reply_documents",
   "n": "crm_service_reply_documents_document_id_fkey",
   "d": "FOREIGN KEY (document_id) REFERENCES documents(id)",
   "ok": true
  }
 },
 {
  "tag": "0438_partner_summary_visibility",
  "kind": "columns",
  "key": "crm_partner_workspace_links.portal_visible",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "portal_visible",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0438_partner_summary_visibility",
  "kind": "columns",
  "key": "crm_partner_workspace_links.version",
  "expected": {
   "t": "crm_partner_workspace_links",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "tables",
  "key": "crm_campaign_revision_commands",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "tables",
  "key": "crm_campaign_revision_reviews",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_future_revisions.setup",
  "expected": {
   "t": "crm_campaign_future_revisions",
   "n": "setup",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.revision_id",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "revision_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.content_hash",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "content_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.setup_hash",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "setup_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.campaign_revision",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "campaign_revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.preview_id",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "preview_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.actor_id",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.command_id",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.reviewed_at",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "reviewed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_commands.actor_id",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_commands.command_id",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_commands.payload_hash",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "n": "payload_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_commands.result",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_commands.created_at",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.audience_hash",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "audience_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.audience_size",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "audience_size",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.audience_bindings",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "audience_bindings",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "cons",
  "key": "crm_campaign_revision_commands.crm_campaign_revision_commands_pkey",
  "expected": {
   "t": "crm_campaign_revision_commands",
   "n": "crm_campaign_revision_commands_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "cons",
  "key": "crm_campaign_revision_reviews.crm_campaign_revision_reviews_pkey",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "crm_campaign_revision_reviews_pkey",
   "d": "PRIMARY KEY (revision_id)",
   "ok": true
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "cons",
  "key": "crm_campaign_revision_reviews.crm_campaign_revision_reviews_revision_id_fkey",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "crm_campaign_revision_reviews_revision_id_fkey",
   "d": "FOREIGN KEY (revision_id) REFERENCES crm_campaign_future_revisions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0424_future_revision_review",
  "kind": "cons",
  "key": "crm_campaign_revision_reviews.crm_campaign_revision_reviews_preview_id_fkey",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "crm_campaign_revision_reviews_preview_id_fkey",
   "d": "FOREIGN KEY (preview_id) REFERENCES campaign_previews(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0425_native_projection_completion",
  "kind": "idx",
  "key": "crm_communication_receipts.crm_comm_canonical_event",
  "expected": {
   "t": "crm_communication_receipts",
   "n": "crm_comm_canonical_event",
   "d": "public.crm_communication_receipts USING btree (((payload ->> ''canonicalEventId''::text))) WHERE (payload ? ''canonicalEventId''::text)",
   "ok": true
  }
 },
 {
  "tag": "0425_native_projection_completion",
  "kind": "func",
  "key": "crm_capture_native_communication().crm_capture_native_communication",
  "expected": {
   "n": "crm_capture_native_communication",
   "t": "crm_capture_native_communication()",
   "d": "23fcfc3aedf59b564e79ef74e8808068"
  }
 },
 {
  "tag": "0425_native_projection_completion",
  "kind": "trig",
  "key": "communication_events.crm_capture_communication_event",
  "expected": {
   "t": "communication_events",
   "n": "crm_capture_communication_event",
   "d": "CREATE TRIGGER crm_capture_communication_event AFTER INSERT OR UPDATE ON public.communication_events FOR EACH ROW EXECUTE FUNCTION crm_capture_native_communication()",
   "ok": "O"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "tables",
  "key": "crm_communication_native_links",
  "expected": {
   "t": "crm_communication_native_links",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "columns",
  "key": "crm_communication_native_links.observation_id",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "observation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "columns",
  "key": "crm_communication_native_links.native_table",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "native_table",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "columns",
  "key": "crm_communication_native_links.native_id",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "native_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "columns",
  "key": "crm_communication_native_links.contact_id",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "contact_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "columns",
  "key": "crm_communication_native_links.created_at",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "cons",
  "key": "crm_communication_native_links.crm_communication_native_links_native_table_check",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "crm_communication_native_links_native_table_check",
   "d": "CHECK ((native_table = ANY (ARRAY[''live_chat_messages''::text, ''inbound_requests''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "cons",
  "key": "crm_communication_native_links.crm_communication_native_links_pkey",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "crm_communication_native_links_pkey",
   "d": "PRIMARY KEY (observation_id)",
   "ok": true
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "cons",
  "key": "crm_communication_native_links.crm_communication_native_links_observation_id_fkey",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "crm_communication_native_links_observation_id_fkey",
   "d": "FOREIGN KEY (observation_id) REFERENCES crm_communication_receipts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "cons",
  "key": "crm_communication_native_links.crm_communication_native_links_contact_id_fkey",
  "expected": {
   "t": "crm_communication_native_links",
   "n": "crm_communication_native_links_contact_id_fkey",
   "d": "FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "func",
  "key": "crm_capture_first_party_receipt().crm_capture_first_party_receipt",
  "expected": {
   "n": "crm_capture_first_party_receipt",
   "t": "crm_capture_first_party_receipt()",
   "d": "5364d1787a8f7226b47bf429dc8a3630"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "func",
  "key": "crm_project_local_receipt(uuid).crm_project_local_receipt",
  "expected": {
   "n": "crm_project_local_receipt",
   "t": "crm_project_local_receipt(uuid)",
   "d": "fd956a66ccfe9599471137bc7321b47c"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "trig",
  "key": "live_chat_messages.crm_capture_site_chat",
  "expected": {
   "t": "live_chat_messages",
   "n": "crm_capture_site_chat",
   "d": "CREATE TRIGGER crm_capture_site_chat AFTER INSERT ON public.live_chat_messages FOR EACH ROW EXECUTE FUNCTION crm_capture_first_party_receipt()",
   "ok": "O"
  }
 },
 {
  "tag": "0426_first_party_recovery",
  "kind": "trig",
  "key": "inbound_requests.crm_capture_public_form",
  "expected": {
   "t": "inbound_requests",
   "n": "crm_capture_public_form",
   "d": "CREATE TRIGGER crm_capture_public_form AFTER INSERT ON public.inbound_requests FOR EACH ROW EXECUTE FUNCTION crm_capture_first_party_receipt()",
   "ok": "O"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "tables",
  "key": "crm_report_runs",
  "expected": {
   "t": "crm_report_runs",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.id",
  "expected": {
   "t": "crm_report_runs",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.request_id",
  "expected": {
   "t": "crm_report_runs",
   "n": "request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.user_id",
  "expected": {
   "t": "crm_report_runs",
   "n": "user_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.account_version",
  "expected": {
   "t": "crm_report_runs",
   "n": "account_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.scheduled_for",
  "expected": {
   "t": "crm_report_runs",
   "n": "scheduled_for",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.report",
  "expected": {
   "t": "crm_report_runs",
   "n": "report",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "columns",
  "key": "crm_report_runs.created_at",
  "expected": {
   "t": "crm_report_runs",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "cons",
  "key": "crm_report_runs.crm_report_runs_pkey",
  "expected": {
   "t": "crm_report_runs",
   "n": "crm_report_runs_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "cons",
  "key": "crm_report_runs.crm_report_runs_request_id_scheduled_for_key",
  "expected": {
   "t": "crm_report_runs",
   "n": "crm_report_runs_request_id_scheduled_for_key",
   "d": "UNIQUE (request_id, scheduled_for)",
   "ok": true
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "cons",
  "key": "crm_report_runs.crm_report_runs_request_id_fkey",
  "expected": {
   "t": "crm_report_runs",
   "n": "crm_report_runs_request_id_fkey",
   "d": "FOREIGN KEY (request_id) REFERENCES crm_report_requests(id)",
   "ok": true
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "cons",
  "key": "crm_report_runs.crm_report_runs_user_id_fkey",
  "expected": {
   "t": "crm_report_runs",
   "n": "crm_report_runs_user_id_fkey",
   "d": "FOREIGN KEY (user_id) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0439_report_summary_runs",
  "kind": "trig",
  "key": "crm_report_runs.crm_keep_report_run",
  "expected": {
   "t": "crm_report_runs",
   "n": "crm_keep_report_run",
   "d": "CREATE TRIGGER crm_keep_report_run BEFORE DELETE OR UPDATE ON public.crm_report_runs FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0427_reviewed_exact_audience",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.audience_hash",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "audience_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0427_reviewed_exact_audience",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.audience_size",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "audience_size",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0427_reviewed_exact_audience",
  "kind": "columns",
  "key": "crm_campaign_revision_reviews.audience_bindings",
  "expected": {
   "t": "crm_campaign_revision_reviews",
   "n": "audience_bindings",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0427_reviewed_exact_audience",
  "kind": "func",
  "key": "crm_preserve_reviewed_audience().crm_preserve_reviewed_audience",
  "expected": {
   "n": "crm_preserve_reviewed_audience",
   "t": "crm_preserve_reviewed_audience()",
   "d": "6ff7bb9b2c6dadd1694241ed73f1f407"
  }
 },
 {
  "tag": "0427_reviewed_exact_audience",
  "kind": "trig",
  "key": "campaign_preview_members.crm_preserve_reviewed_audience",
  "expected": {
   "t": "campaign_preview_members",
   "n": "crm_preserve_reviewed_audience",
   "d": "CREATE TRIGGER crm_preserve_reviewed_audience BEFORE INSERT OR DELETE OR UPDATE ON public.campaign_preview_members FOR EACH ROW EXECUTE FUNCTION crm_preserve_reviewed_audience()",
   "ok": "O"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "tables",
  "key": "crm_gmail_metadata_recovery",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.account_email",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "account_email",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.anchor_history_id",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "anchor_history_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.page_token",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "page_token",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.state",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.last_error",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "last_error",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.scanned",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "scanned",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.version",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "columns",
  "key": "crm_gmail_metadata_recovery.updated_at",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "cons",
  "key": "crm_gmail_metadata_recovery.crm_gmail_metadata_recovery_state_check",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "crm_gmail_metadata_recovery_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''scanning''::text, ''catchup''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "cons",
  "key": "crm_gmail_metadata_recovery.crm_gmail_metadata_recovery_pkey",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "crm_gmail_metadata_recovery_pkey",
   "d": "PRIMARY KEY (account_email)",
   "ok": true
  }
 },
 {
  "tag": "0428_gmail_metadata_recovery",
  "kind": "cons",
  "key": "crm_gmail_metadata_recovery.crm_gmail_metadata_recovery_account_email_fkey",
  "expected": {
   "t": "crm_gmail_metadata_recovery",
   "n": "crm_gmail_metadata_recovery_account_email_fkey",
   "d": "FOREIGN KEY (account_email) REFERENCES gmail_mailbox_reader_state(account_email) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "tables",
  "key": "crm_attribution_coverage",
  "expected": {
   "t": "crm_attribution_coverage",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "tables",
  "key": "crm_attribution_occurrences",
  "expected": {
   "t": "crm_attribution_occurrences",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_coverage.singleton",
  "expected": {
   "t": "crm_attribution_coverage",
   "n": "singleton",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_coverage.started_at",
  "expected": {
   "t": "crm_attribution_coverage",
   "n": "started_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.source_kind",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "source_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.source_id",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "source_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.stage",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "stage",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.revision",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "revision",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.deal_id",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "deal_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.inquiry_id",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "inquiry_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.occurred_at",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.time_basis",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "time_basis",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.replaces_id",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "replaces_id",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.id",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "8aed7a30af8cc8b0e1acce0ab7256312"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.recorded_at",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "recorded_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.valid",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "valid",
   "typ": "boolean",
   "nn": true,
   "def": "b326b5062b2f0e69046810717534cb09"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "columns",
  "key": "crm_attribution_occurrences.details",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "details",
   "typ": "jsonb",
   "nn": true,
   "def": "f3db357cf4f4a03883484fa3281a056c"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "idx",
  "key": "crm_attribution_occurrences.crm_attribution_occurrence_scope",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrence_scope",
   "d": "public.crm_attribution_occurrences USING btree (deal_id, recorded_at, stage)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_coverage.crm_attribution_coverage_singleton_check",
  "expected": {
   "t": "crm_attribution_coverage",
   "n": "crm_attribution_coverage_singleton_check",
   "d": "CHECK (singleton)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_coverage.crm_attribution_coverage_pkey",
  "expected": {
   "t": "crm_attribution_coverage",
   "n": "crm_attribution_coverage_pkey",
   "d": "PRIMARY KEY (singleton)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_occurrences.crm_attribution_occurrences_stage_check",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrences_stage_check",
   "d": "CHECK ((stage = ANY (ARRAY[''inquiry''::text, ''opportunity_created''::text, ''opportunity_reviewed''::text, ''application''::text, ''boarding''::text, ''live_merchant''::text, ''residual_reconciled''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_occurrences.crm_attribution_occurrences_time_basis_check",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrences_time_basis_check",
   "d": "CHECK ((time_basis = ANY (ARRAY[''source_timestamp''::text, ''recorded_transition''::text, ''staff_review''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_occurrences.crm_attribution_occurrences_pkey",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrences_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_occurrences.crm_attribution_occurrences_replaces_id_key",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrences_replaces_id_key",
   "d": "UNIQUE (replaces_id)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_occurrences.crm_attribution_occurrences_source_kind_source_id_stage_rev_key",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrences_source_kind_source_id_stage_rev_key",
   "d": "UNIQUE (source_kind, source_id, stage, revision)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "cons",
  "key": "crm_attribution_occurrences.crm_attribution_occurrences_replaces_id_fkey",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_attribution_occurrences_replaces_id_fkey",
   "d": "FOREIGN KEY (replaces_id) REFERENCES crm_attribution_occurrences(id)",
   "ok": true
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "func",
  "key": "crm_append_attribution_occurrence(text,text,text,integer,uuid,timestamp with time zone,text,boolean,jsonb).crm_append_attribution_occurrence",
  "expected": {
   "n": "crm_append_attribution_occurrence",
   "t": "crm_append_attribution_occurrence(text,text,text,integer,uuid,timestamp with time zone,text,boolean,jsonb)",
   "d": "1531a9017d4fa5ed75dcad7b44c19c5a"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "func",
  "key": "crm_capture_attribution_occurrence().crm_capture_attribution_occurrence",
  "expected": {
   "n": "crm_capture_attribution_occurrence",
   "t": "crm_capture_attribution_occurrence()",
   "d": "51fa9798f7c6f569eefa121da77bce03"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "crm_attribution_coverage.crm_keep_attribution_coverage",
  "expected": {
   "t": "crm_attribution_coverage",
   "n": "crm_keep_attribution_coverage",
   "d": "CREATE TRIGGER crm_keep_attribution_coverage BEFORE DELETE OR UPDATE ON public.crm_attribution_coverage FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "crm_attribution_occurrences.crm_keep_attribution_occurrence",
  "expected": {
   "t": "crm_attribution_occurrences",
   "n": "crm_keep_attribution_occurrence",
   "d": "CREATE TRIGGER crm_keep_attribution_occurrence BEFORE DELETE OR UPDATE ON public.crm_attribution_occurrences FOR EACH ROW EXECUTE FUNCTION crm_keep_operations_evidence()",
   "ok": "O"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "inbound_requests.crm_capture_inquiry",
  "expected": {
   "t": "inbound_requests",
   "n": "crm_capture_inquiry",
   "d": "CREATE TRIGGER crm_capture_inquiry AFTER INSERT OR UPDATE ON public.inbound_requests FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence()",
   "ok": "O"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "deals.crm_capture_deal_occurrence",
  "expected": {
   "t": "deals",
   "n": "crm_capture_deal_occurrence",
   "d": "CREATE TRIGGER crm_capture_deal_occurrence AFTER INSERT OR UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence()",
   "ok": "O"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "merchant_applications.crm_capture_application",
  "expected": {
   "t": "merchant_applications",
   "n": "crm_capture_application",
   "d": "CREATE TRIGGER crm_capture_application AFTER INSERT OR UPDATE ON public.merchant_applications FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence()",
   "ok": "O"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "merchant_mids.crm_capture_live_merchant",
  "expected": {
   "t": "merchant_mids",
   "n": "crm_capture_live_merchant",
   "d": "CREATE TRIGGER crm_capture_live_merchant AFTER INSERT OR UPDATE ON public.merchant_mids FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence()",
   "ok": "O"
  }
 },
 {
  "tag": "0441_attribution_occurrences",
  "kind": "trig",
  "key": "crm_finance_reviews.crm_capture_residual_review",
  "expected": {
   "t": "crm_finance_reviews",
   "n": "crm_capture_residual_review",
   "d": "CREATE TRIGGER crm_capture_residual_review AFTER INSERT ON public.crm_finance_reviews FOR EACH ROW EXECUTE FUNCTION crm_capture_attribution_occurrence()",
   "ok": "O"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "tables",
  "key": "crm_campaign_future_adoptions",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.revision_id",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "revision_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.actor_id",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.command_id",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.content_hash",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "content_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.audience_hash",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "audience_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.audience_bindings",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "audience_bindings",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.expires_at",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.state",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.rolled_back_at",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "rolled_back_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.version",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "columns",
  "key": "crm_campaign_future_adoptions.created_at",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "cons",
  "key": "crm_campaign_future_adoptions.crm_campaign_future_adoptions_audience_bindings_check",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "crm_campaign_future_adoptions_audience_bindings_check",
   "d": "CHECK ((jsonb_typeof(audience_bindings) = ''array''::text))",
   "ok": true
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "cons",
  "key": "crm_campaign_future_adoptions.crm_campaign_future_adoptions_state_check",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "crm_campaign_future_adoptions_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''adopted_held''::text, ''rolled_back''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "cons",
  "key": "crm_campaign_future_adoptions.crm_campaign_future_adoptions_pkey",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "crm_campaign_future_adoptions_pkey",
   "d": "PRIMARY KEY (revision_id)",
   "ok": true
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "cons",
  "key": "crm_campaign_future_adoptions.crm_campaign_future_adoptions_revision_id_fkey",
  "expected": {
   "t": "crm_campaign_future_adoptions",
   "n": "crm_campaign_future_adoptions_revision_id_fkey",
   "d": "FOREIGN KEY (revision_id) REFERENCES crm_campaign_future_revisions(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0429_exact_future_adoption",
  "kind": "func",
  "key": "crm_future_package_admitted(uuid,integer,integer,text).crm_future_package_admitted",
  "expected": {
   "n": "crm_future_package_admitted",
   "t": "crm_future_package_admitted(uuid,integer,integer,text)",
   "d": "15db93bac76fc151d3679f221396cb55"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "tables",
  "key": "crm_master_record_retention",
  "expected": {
   "t": "crm_master_record_retention",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.kind",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.record_id",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "record_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.state",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.reason",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.changed_by",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "changed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.version",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.changed_at",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "changed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "columns",
  "key": "crm_master_record_retention.restore_state",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "restore_state",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "idx",
  "key": "crm_master_record_retention.crm_master_retention_archive",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_retention_archive",
   "d": "public.crm_master_record_retention USING btree (kind, record_id) WHERE (state = ''archived''::text)",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_kind_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''company''::text, ''location''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_record_id_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_record_id_check",
   "d": "CHECK ((record_id > 0))",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_version_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_version_check",
   "d": "CHECK ((version > 0))",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_reason_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_reason_check",
   "d": "CHECK (((length(TRIM(BOTH FROM reason)) >= 10) AND (length(TRIM(BOTH FROM reason)) <= 2000)))",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_pkey",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_pkey",
   "d": "PRIMARY KEY (kind, record_id)",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_changed_by_fkey",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_changed_by_fkey",
   "d": "FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_state_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''active''::text, ''archived''::text, ''trashed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0442_master_record_retention",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_restore_state_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_restore_state_check",
   "d": "CHECK ((((state = ''trashed''::text) AND (restore_state IS NOT NULL) AND (restore_state = ANY (ARRAY[''active''::text, ''archived''::text]))) OR ((state <> ''trashed''::text) AND (restore_state IS NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0443_master_record_trash",
  "kind": "columns",
  "key": "crm_master_record_retention.restore_state",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "restore_state",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0443_master_record_trash",
  "kind": "idx",
  "key": "crm_master_record_retention.crm_master_retention_trash",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_retention_trash",
   "d": "public.crm_master_record_retention USING btree (kind, record_id) WHERE (state = ''trashed''::text)",
   "ok": true
  }
 },
 {
  "tag": "0443_master_record_trash",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_state_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''active''::text, ''archived''::text, ''trashed''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0443_master_record_trash",
  "kind": "cons",
  "key": "crm_master_record_retention.crm_master_record_retention_restore_state_check",
  "expected": {
   "t": "crm_master_record_retention",
   "n": "crm_master_record_retention_restore_state_check",
   "d": "CHECK ((((state = ''trashed''::text) AND (restore_state IS NOT NULL) AND (restore_state = ANY (ARRAY[''active''::text, ''archived''::text]))) OR ((state <> ''trashed''::text) AND (restore_state IS NULL))))",
   "ok": true
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "tables",
  "key": "crm_work_trash",
  "expected": {
   "t": "crm_work_trash",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "tables",
  "key": "crm_work_trash_receipts",
  "expected": {
   "t": "crm_work_trash_receipts",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.object_kind",
  "expected": {
   "t": "crm_work_trash",
   "n": "object_kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.object_id",
  "expected": {
   "t": "crm_work_trash",
   "n": "object_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.trashed_by",
  "expected": {
   "t": "crm_work_trash",
   "n": "trashed_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.reason",
  "expected": {
   "t": "crm_work_trash",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.restored_at",
  "expected": {
   "t": "crm_work_trash",
   "n": "restored_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.restored_by",
  "expected": {
   "t": "crm_work_trash",
   "n": "restored_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash.trashed_at",
  "expected": {
   "t": "crm_work_trash",
   "n": "trashed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash_receipts.actor_id",
  "expected": {
   "t": "crm_work_trash_receipts",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash_receipts.command_id",
  "expected": {
   "t": "crm_work_trash_receipts",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash_receipts.intent_hash",
  "expected": {
   "t": "crm_work_trash_receipts",
   "n": "intent_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash_receipts.result",
  "expected": {
   "t": "crm_work_trash_receipts",
   "n": "result",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "columns",
  "key": "crm_work_trash_receipts.created_at",
  "expected": {
   "t": "crm_work_trash_receipts",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "idx",
  "key": "crm_work_trash.crm_work_trash_active",
  "expected": {
   "t": "crm_work_trash",
   "n": "crm_work_trash_active",
   "d": "public.crm_work_trash USING btree (object_kind, object_id) WHERE (restored_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "cons",
  "key": "crm_work_trash.crm_work_trash_object_kind_check",
  "expected": {
   "t": "crm_work_trash",
   "n": "crm_work_trash_object_kind_check",
   "d": "CHECK ((object_kind = ANY (ARRAY[''task''::text, ''ticket''::text, ''rfi''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "cons",
  "key": "crm_work_trash.crm_work_trash_object_id_check",
  "expected": {
   "t": "crm_work_trash",
   "n": "crm_work_trash_object_id_check",
   "d": "CHECK ((object_id > 0))",
   "ok": true
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "cons",
  "key": "crm_work_trash.crm_work_trash_pkey",
  "expected": {
   "t": "crm_work_trash",
   "n": "crm_work_trash_pkey",
   "d": "PRIMARY KEY (object_kind, object_id)",
   "ok": true
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "cons",
  "key": "crm_work_trash_receipts.crm_work_trash_receipts_pkey",
  "expected": {
   "t": "crm_work_trash_receipts",
   "n": "crm_work_trash_receipts_pkey",
   "d": "PRIMARY KEY (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "func",
  "key": "crm_guard_trashed_work().crm_guard_trashed_work",
  "expected": {
   "n": "crm_guard_trashed_work",
   "t": "crm_guard_trashed_work()",
   "d": "5334b9f8c9c914985bdcf4fa158a3c64"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "func",
  "key": "crm_work_is_active(text,integer).crm_work_is_active",
  "expected": {
   "n": "crm_work_is_active",
   "t": "crm_work_is_active(text,integer)",
   "d": "2dd1854242c1f0660bff999dcce3c017"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "func",
  "key": "crm_guard_trashed_case_child().crm_guard_trashed_case_child",
  "expected": {
   "n": "crm_guard_trashed_case_child",
   "t": "crm_guard_trashed_case_child()",
   "d": "e67ec548b94845c6027fe2e801358897"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "func",
  "key": "crm_guard_trashed_rfi_review().crm_guard_trashed_rfi_review",
  "expected": {
   "n": "crm_guard_trashed_rfi_review",
   "t": "crm_guard_trashed_rfi_review()",
   "d": "4f73a43cfb87c6fedfe5b45721909386"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "tasks.crm_task_trash_guard",
  "expected": {
   "t": "tasks",
   "n": "crm_task_trash_guard",
   "d": "CREATE TRIGGER crm_task_trash_guard BEFORE DELETE OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_work(''task'')",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "tickets.crm_ticket_trash_guard",
  "expected": {
   "t": "tickets",
   "n": "crm_ticket_trash_guard",
   "d": "CREATE TRIGGER crm_ticket_trash_guard BEFORE DELETE OR UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_work(''ticket'')",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "rfis.crm_rfi_trash_guard",
  "expected": {
   "t": "rfis",
   "n": "crm_rfi_trash_guard",
   "d": "CREATE TRIGGER crm_rfi_trash_guard BEFORE DELETE OR UPDATE ON public.rfis FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_work(''rfi'')",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "ticket_comments.crm_ticket_comment_trash_guard",
  "expected": {
   "t": "ticket_comments",
   "n": "crm_ticket_comment_trash_guard",
   "d": "CREATE TRIGGER crm_ticket_comment_trash_guard BEFORE INSERT OR UPDATE ON public.ticket_comments FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child()",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "crm_service_actions.crm_ticket_action_trash_guard",
  "expected": {
   "t": "crm_service_actions",
   "n": "crm_ticket_action_trash_guard",
   "d": "CREATE TRIGGER crm_ticket_action_trash_guard BEFORE INSERT OR UPDATE ON public.crm_service_actions FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child()",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "crm_portal_replies.crm_ticket_reply_trash_guard",
  "expected": {
   "t": "crm_portal_replies",
   "n": "crm_ticket_reply_trash_guard",
   "d": "CREATE TRIGGER crm_ticket_reply_trash_guard BEFORE INSERT OR UPDATE ON public.crm_portal_replies FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child()",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "review_queue.crm_rfi_review_trash_guard",
  "expected": {
   "t": "review_queue",
   "n": "crm_rfi_review_trash_guard",
   "d": "CREATE TRIGGER crm_rfi_review_trash_guard BEFORE INSERT OR UPDATE ON public.review_queue FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_rfi_review()",
   "ok": "O"
  }
 },
 {
  "tag": "0444_work_local_trash",
  "kind": "trig",
  "key": "tasks.crm_task_case_trash_guard",
  "expected": {
   "t": "tasks",
   "n": "crm_task_case_trash_guard",
   "d": "CREATE TRIGGER crm_task_case_trash_guard BEFORE INSERT OR UPDATE OF ticket_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION crm_guard_trashed_case_child()",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "tables",
  "key": "crm_draft_trash",
  "expected": {
   "t": "crm_draft_trash",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "tables",
  "key": "crm_campaign_step_trash",
  "expected": {
   "t": "crm_campaign_step_trash",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.kind",
  "expected": {
   "t": "crm_draft_trash",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.object_id",
  "expected": {
   "t": "crm_draft_trash",
   "n": "object_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.state",
  "expected": {
   "t": "crm_draft_trash",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.before_snapshot",
  "expected": {
   "t": "crm_draft_trash",
   "n": "before_snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.reason",
  "expected": {
   "t": "crm_draft_trash",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.trashed_by",
  "expected": {
   "t": "crm_draft_trash",
   "n": "trashed_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.restored_by",
  "expected": {
   "t": "crm_draft_trash",
   "n": "restored_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.restored_at",
  "expected": {
   "t": "crm_draft_trash",
   "n": "restored_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.version",
  "expected": {
   "t": "crm_draft_trash",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_draft_trash.trashed_at",
  "expected": {
   "t": "crm_draft_trash",
   "n": "trashed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.step_id",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "step_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.campaign_id",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "campaign_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.state",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.snapshot",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "snapshot",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.removed_by",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "removed_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.restored_by",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "restored_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.restored_at",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "restored_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.version",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "columns",
  "key": "crm_campaign_step_trash.removed_at",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "removed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "idx",
  "key": "crm_draft_trash.crm_draft_trash_state_idx",
  "expected": {
   "t": "crm_draft_trash",
   "n": "crm_draft_trash_state_idx",
   "d": "public.crm_draft_trash USING btree (kind, state, object_id)",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "idx",
  "key": "crm_campaign_step_trash.crm_campaign_step_trash_parent_idx",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "crm_campaign_step_trash_parent_idx",
   "d": "public.crm_campaign_step_trash USING btree (campaign_id, state, step_id)",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "cons",
  "key": "crm_draft_trash.crm_draft_trash_kind_check",
  "expected": {
   "t": "crm_draft_trash",
   "n": "crm_draft_trash_kind_check",
   "d": "CHECK ((kind = ANY (ARRAY[''campaign''::text, ''sequence''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "cons",
  "key": "crm_draft_trash.crm_draft_trash_state_check",
  "expected": {
   "t": "crm_draft_trash",
   "n": "crm_draft_trash_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''trashed''::text, ''restored''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "cons",
  "key": "crm_draft_trash.crm_draft_trash_pkey",
  "expected": {
   "t": "crm_draft_trash",
   "n": "crm_draft_trash_pkey",
   "d": "PRIMARY KEY (kind, object_id)",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "cons",
  "key": "crm_campaign_step_trash.crm_campaign_step_trash_state_check",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "crm_campaign_step_trash_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''trashed''::text, ''restored''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "cons",
  "key": "crm_campaign_step_trash.crm_campaign_step_trash_pkey",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "crm_campaign_step_trash_pkey",
   "d": "PRIMARY KEY (step_id)",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "cons",
  "key": "crm_campaign_step_trash.crm_campaign_step_trash_campaign_id_fkey",
  "expected": {
   "t": "crm_campaign_step_trash",
   "n": "crm_campaign_step_trash_campaign_id_fkey",
   "d": "FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "func",
  "key": "crm_guard_draft_trash_parent().crm_guard_draft_trash_parent",
  "expected": {
   "n": "crm_guard_draft_trash_parent",
   "t": "crm_guard_draft_trash_parent()",
   "d": "ba15ecef4ee8dc4ed4ba13dd857b57f4"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "func",
  "key": "crm_guard_campaign_step_removal().crm_guard_campaign_step_removal",
  "expected": {
   "n": "crm_guard_campaign_step_removal",
   "t": "crm_guard_campaign_step_removal()",
   "d": "39a09d28ad169d571a7126a27fab8ab0"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "func",
  "key": "crm_guard_draft_trash_child().crm_guard_draft_trash_child",
  "expected": {
   "n": "crm_guard_draft_trash_child",
   "t": "crm_guard_draft_trash_child()",
   "d": "2c86c391d31c623b8f1283e5f8e24972"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaigns.crm_campaign_trash_parent",
  "expected": {
   "t": "campaigns",
   "n": "crm_campaign_trash_parent",
   "d": "CREATE TRIGGER crm_campaign_trash_parent BEFORE DELETE OR UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_parent()",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "follow_up_sequences.crm_sequence_trash_parent",
  "expected": {
   "t": "follow_up_sequences",
   "n": "crm_sequence_trash_parent",
   "d": "CREATE TRIGGER crm_sequence_trash_parent BEFORE DELETE OR UPDATE ON public.follow_up_sequences FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_parent()",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaign_steps.crm_retain_removed_campaign_step",
  "expected": {
   "t": "campaign_steps",
   "n": "crm_retain_removed_campaign_step",
   "d": "CREATE TRIGGER crm_retain_removed_campaign_step BEFORE DELETE ON public.campaign_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_campaign_step_removal()",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaign_steps.crm_campaign_trash_steps",
  "expected": {
   "t": "campaign_steps",
   "n": "crm_campaign_trash_steps",
   "d": "CREATE TRIGGER crm_campaign_trash_steps BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, step_order, step_type, delay_days, subject, body_template, channel ON public.campaign_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "outbound_messages.crm_campaign_trash_messages",
  "expected": {
   "t": "outbound_messages",
   "n": "crm_campaign_trash_messages",
   "d": "CREATE TRIGGER crm_campaign_trash_messages BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, step_id, status, scheduled_for, sending_at, sent_at, metadata, ghl_message_id, to_email, to_phone, subject, body, personalized_subject, personalized_body, contact_id, prospect_id, channel ON public.outbound_messages FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaign_queue_runs.crm_campaign_trash_queues",
  "expected": {
   "t": "campaign_queue_runs",
   "n": "crm_campaign_trash_queues",
   "d": "CREATE TRIGGER crm_campaign_trash_queues BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, state, failure_code, claim_token, lease_expires_at ON public.campaign_queue_runs FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaign_previews.crm_campaign_trash_previews",
  "expected": {
   "t": "campaign_previews",
   "n": "crm_campaign_trash_previews",
   "d": "CREATE TRIGGER crm_campaign_trash_previews BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, status, targeting_hash, expires_at, consumed_at ON public.campaign_previews FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaign_approvals.crm_campaign_trash_approvals",
  "expected": {
   "t": "campaign_approvals",
   "n": "crm_campaign_trash_approvals",
   "d": "CREATE TRIGGER crm_campaign_trash_approvals BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, revision, scope_hash ON public.campaign_approvals FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "sequence_steps.crm_sequence_trash_steps",
  "expected": {
   "t": "sequence_steps",
   "n": "crm_sequence_trash_steps",
   "d": "CREATE TRIGGER crm_sequence_trash_steps BEFORE INSERT OR DELETE OR UPDATE OF sequence_id, step_order, action_type, delay_days, delay_hours, subject, body, config, template_id, variant_b_subject, variant_b_body ON public.sequence_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "sequence_enrollments.crm_sequence_trash_members",
  "expected": {
   "t": "sequence_enrollments",
   "n": "crm_sequence_trash_members",
   "d": "CREATE TRIGGER crm_sequence_trash_members BEFORE INSERT OR DELETE OR UPDATE OF sequence_id, contact_id, deal_id, current_step, status, next_action_at, metadata, website_admission_id ON public.sequence_enrollments FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "outbound_send_log.crm_sequence_trash_claims",
  "expected": {
   "t": "outbound_send_log",
   "n": "crm_sequence_trash_claims",
   "d": "CREATE TRIGGER crm_sequence_trash_claims BEFORE INSERT OR UPDATE OF sequence_id, sequence_enrollment_id, contact_id, channel, status, idempotency_key ON public.outbound_send_log FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "campaign_queue_items.crm_campaign_trash_queue_items",
  "expected": {
   "t": "campaign_queue_items",
   "n": "crm_campaign_trash_queue_items",
   "d": "CREATE TRIGGER crm_campaign_trash_queue_items BEFORE INSERT OR DELETE OR UPDATE OF queue_run_id, step_id, contact_id, disposition, outbound_message_id ON public.campaign_queue_items FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''unused_parent'')",
   "ok": "O"
  }
 },
 {
  "tag": "0445_local_draft_trash",
  "kind": "trig",
  "key": "post_enrichment_enrollment_intents.crm_sequence_trash_intakes",
  "expected": {
   "t": "post_enrichment_enrollment_intents",
   "n": "crm_sequence_trash_intakes",
   "d": "CREATE TRIGGER crm_sequence_trash_intakes BEFORE INSERT OR DELETE OR UPDATE OF sequence_id, status, last_error_code, claim_token, lease_expires_at ON public.post_enrichment_enrollment_intents FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0446_intake_trash",
  "kind": "columns",
  "key": "crm_intake_accountability.trashed_at",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "trashed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0446_intake_trash",
  "kind": "columns",
  "key": "crm_intake_accountability.trashed_by",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "trashed_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0446_intake_trash",
  "kind": "idx",
  "key": "crm_intake_accountability.crm_intake_trash_recent",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_intake_trash_recent",
   "d": "public.crm_intake_accountability USING btree (trashed_at DESC, source_id) WHERE (trashed_at IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0446_intake_trash",
  "kind": "cons",
  "key": "crm_intake_accountability.crm_closed_intake_trash",
  "expected": {
   "t": "crm_intake_accountability",
   "n": "crm_closed_intake_trash",
   "d": "CHECK ((((trashed_at IS NULL) AND (trashed_by IS NULL)) OR ((trashed_at IS NOT NULL) AND (trashed_by IS NOT NULL) AND (closed_at IS NOT NULL) AND (source_kind = ''forms''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0447_contact_edit_version",
  "kind": "columns",
  "key": "contacts.edit_version",
  "expected": {
   "t": "contacts",
   "n": "edit_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0447_contact_edit_version",
  "kind": "func",
  "key": "crm_contact_edit_version().crm_contact_edit_version",
  "expected": {
   "n": "crm_contact_edit_version",
   "t": "crm_contact_edit_version()",
   "d": "ca977f086e4c784c9ce6ad8ef98d1b5c"
  }
 },
 {
  "tag": "0447_contact_edit_version",
  "kind": "trig",
  "key": "contacts.crm_contact_edit_version",
  "expected": {
   "t": "contacts",
   "n": "crm_contact_edit_version",
   "d": "CREATE TRIGGER crm_contact_edit_version BEFORE UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION crm_contact_edit_version()",
   "ok": "O"
  }
 },
 {
  "tag": "0448_partner_org_archive",
  "kind": "columns",
  "key": "partner_organizations.archived_at",
  "expected": {
   "t": "partner_organizations",
   "n": "archived_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0448_partner_org_archive",
  "kind": "columns",
  "key": "partner_organizations.archive_prior_status",
  "expected": {
   "t": "partner_organizations",
   "n": "archive_prior_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0448_partner_org_archive",
  "kind": "columns",
  "key": "partner_organizations.archive_version",
  "expected": {
   "t": "partner_organizations",
   "n": "archive_version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0449_company_steward",
  "kind": "columns",
  "key": "companies.steward_user_id",
  "expected": {
   "t": "companies",
   "n": "steward_user_id",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0449_company_steward",
  "kind": "idx",
  "key": "companies.companies_steward_idx",
  "expected": {
   "t": "companies",
   "n": "companies_steward_idx",
   "d": "public.companies USING btree (steward_user_id, id)",
   "ok": true
  }
 },
 {
  "tag": "0449_company_steward",
  "kind": "func",
  "key": "crm_company_creator_and_steward().crm_company_creator_and_steward",
  "expected": {
   "n": "crm_company_creator_and_steward",
   "t": "crm_company_creator_and_steward()",
   "d": "13b84b18ba20712e0791a42c14109507"
  }
 },
 {
  "tag": "0449_company_steward",
  "kind": "trig",
  "key": "companies.crm_company_creator_and_steward",
  "expected": {
   "t": "companies",
   "n": "crm_company_creator_and_steward",
   "d": "CREATE TRIGGER crm_company_creator_and_steward BEFORE INSERT OR UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION crm_company_creator_and_steward()",
   "ok": "O"
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "tables",
  "key": "crm_saved_view_team_grants",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "columns",
  "key": "crm_saved_view_team_grants.view_id",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "view_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "columns",
  "key": "crm_saved_view_team_grants.team",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "team",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "columns",
  "key": "crm_saved_view_team_grants.granted_by",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "granted_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "columns",
  "key": "crm_saved_view_team_grants.revoked_at",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "revoked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "columns",
  "key": "crm_saved_view_team_grants.granted_at",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "granted_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "idx",
  "key": "crm_saved_view_team_grants.crm_saved_view_team_live",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "crm_saved_view_team_live",
   "d": "public.crm_saved_view_team_grants USING btree (team, view_id) WHERE (revoked_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "cons",
  "key": "crm_saved_view_team_grants.crm_saved_view_team_grants_team_check",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "crm_saved_view_team_grants_team_check",
   "d": "CHECK (((length(TRIM(BOTH FROM team)) >= 1) AND (length(TRIM(BOTH FROM team)) <= 180)))",
   "ok": true
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "cons",
  "key": "crm_saved_view_team_grants.crm_saved_view_team_grants_pkey",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "crm_saved_view_team_grants_pkey",
   "d": "PRIMARY KEY (view_id, team)",
   "ok": true
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "cons",
  "key": "crm_saved_view_team_grants.crm_saved_view_team_grants_view_id_fkey",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "crm_saved_view_team_grants_view_id_fkey",
   "d": "FOREIGN KEY (view_id) REFERENCES saved_filters(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0451_saved_view_team_grants",
  "kind": "cons",
  "key": "crm_saved_view_team_grants.crm_saved_view_team_grants_granted_by_fkey",
  "expected": {
   "t": "crm_saved_view_team_grants",
   "n": "crm_saved_view_team_grants_granted_by_fkey",
   "d": "FOREIGN KEY (granted_by) REFERENCES users(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "func",
  "key": "crm_guard_draft_trash_child().crm_guard_draft_trash_child",
  "expected": {
   "n": "crm_guard_draft_trash_child",
   "t": "crm_guard_draft_trash_child()",
   "d": "2c86c391d31c623b8f1283e5f8e24972"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "campaign_steps.crm_campaign_trash_steps",
  "expected": {
   "t": "campaign_steps",
   "n": "crm_campaign_trash_steps",
   "d": "CREATE TRIGGER crm_campaign_trash_steps BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, step_order, step_type, delay_days, subject, body_template, channel ON public.campaign_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "outbound_messages.crm_campaign_trash_messages",
  "expected": {
   "t": "outbound_messages",
   "n": "crm_campaign_trash_messages",
   "d": "CREATE TRIGGER crm_campaign_trash_messages BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, step_id, status, scheduled_for, sending_at, sent_at, metadata, ghl_message_id, to_email, to_phone, subject, body, personalized_subject, personalized_body, contact_id, prospect_id, channel ON public.outbound_messages FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "campaign_queue_runs.crm_campaign_trash_queues",
  "expected": {
   "t": "campaign_queue_runs",
   "n": "crm_campaign_trash_queues",
   "d": "CREATE TRIGGER crm_campaign_trash_queues BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, state, failure_code, claim_token, lease_expires_at ON public.campaign_queue_runs FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "campaign_previews.crm_campaign_trash_previews",
  "expected": {
   "t": "campaign_previews",
   "n": "crm_campaign_trash_previews",
   "d": "CREATE TRIGGER crm_campaign_trash_previews BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, status, targeting_hash, expires_at, consumed_at ON public.campaign_previews FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "campaign_approvals.crm_campaign_trash_approvals",
  "expected": {
   "t": "campaign_approvals",
   "n": "crm_campaign_trash_approvals",
   "d": "CREATE TRIGGER crm_campaign_trash_approvals BEFORE INSERT OR DELETE OR UPDATE OF campaign_id, revision, scope_hash ON public.campaign_approvals FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''campaign_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "sequence_steps.crm_sequence_trash_steps",
  "expected": {
   "t": "sequence_steps",
   "n": "crm_sequence_trash_steps",
   "d": "CREATE TRIGGER crm_sequence_trash_steps BEFORE INSERT OR DELETE OR UPDATE OF sequence_id, step_order, action_type, delay_days, delay_hours, subject, body, config, template_id, variant_b_subject, variant_b_body ON public.sequence_steps FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "sequence_enrollments.crm_sequence_trash_members",
  "expected": {
   "t": "sequence_enrollments",
   "n": "crm_sequence_trash_members",
   "d": "CREATE TRIGGER crm_sequence_trash_members BEFORE INSERT OR DELETE OR UPDATE OF sequence_id, contact_id, deal_id, current_step, status, next_action_at, metadata, website_admission_id ON public.sequence_enrollments FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "outbound_send_log.crm_sequence_trash_claims",
  "expected": {
   "t": "outbound_send_log",
   "n": "crm_sequence_trash_claims",
   "d": "CREATE TRIGGER crm_sequence_trash_claims BEFORE INSERT OR UPDATE OF sequence_id, sequence_enrollment_id, contact_id, channel, status, idempotency_key ON public.outbound_send_log FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "campaign_queue_items.crm_campaign_trash_queue_items",
  "expected": {
   "t": "campaign_queue_items",
   "n": "crm_campaign_trash_queue_items",
   "d": "CREATE TRIGGER crm_campaign_trash_queue_items BEFORE INSERT OR DELETE OR UPDATE OF queue_run_id, step_id, contact_id, disposition, outbound_message_id ON public.campaign_queue_items FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''campaign'', ''unused_parent'')",
   "ok": "O"
  }
 },
 {
  "tag": "0452_nonblocking_draft_child_claims",
  "kind": "trig",
  "key": "post_enrichment_enrollment_intents.crm_sequence_trash_intakes",
  "expected": {
   "t": "post_enrichment_enrollment_intents",
   "n": "crm_sequence_trash_intakes",
   "d": "CREATE TRIGGER crm_sequence_trash_intakes BEFORE INSERT OR DELETE OR UPDATE OF sequence_id, status, last_error_code, claim_token, lease_expires_at ON public.post_enrichment_enrollment_intents FOR EACH ROW EXECUTE FUNCTION crm_guard_draft_trash_child(''sequence'', ''sequence_id'')",
   "ok": "O"
  }
 },
 {
  "tag": "0453_quarantined_native_capture",
  "kind": "func",
  "key": "crm_quarantine_native_receipt(text,text,text,text,jsonb).crm_quarantine_native_receipt",
  "expected": {
   "n": "crm_quarantine_native_receipt",
   "t": "crm_quarantine_native_receipt(text,text,text,text,jsonb)",
   "d": "9d7129c9ccb36fbfbc81455eade0ec19"
  }
 },
 {
  "tag": "0453_quarantined_native_capture",
  "kind": "func",
  "key": "crm_capture_native_communication().crm_capture_native_communication",
  "expected": {
   "n": "crm_capture_native_communication",
   "t": "crm_capture_native_communication()",
   "d": "23fcfc3aedf59b564e79ef74e8808068"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "tables",
  "key": "crm_inbox_backfill_progress",
  "expected": {
   "t": "crm_inbox_backfill_progress",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "columns",
  "key": "inbox_items.source_projection",
  "expected": {
   "t": "inbox_items",
   "n": "source_projection",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "columns",
  "key": "crm_inbox_backfill_progress.source",
  "expected": {
   "t": "crm_inbox_backfill_progress",
   "n": "source",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "columns",
  "key": "crm_inbox_backfill_progress.last_id",
  "expected": {
   "t": "crm_inbox_backfill_progress",
   "n": "last_id",
   "typ": "bigint",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "columns",
  "key": "crm_inbox_backfill_progress.updated_at",
  "expected": {
   "t": "crm_inbox_backfill_progress",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "idx",
  "key": "inbox_items.inbox_stored_all_page_idx",
  "expected": {
   "t": "inbox_items",
   "n": "inbox_stored_all_page_idx",
   "d": "public.inbox_items USING btree (COALESCE(source_received_at, (created_at AT TIME ZONE ''UTC''::text)) DESC, id DESC)",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "idx",
  "key": "inbox_items.inbox_stored_page_idx",
  "expected": {
   "t": "inbox_items",
   "n": "inbox_stored_page_idx",
   "d": "public.inbox_items USING btree (source_item_type, COALESCE(source_received_at, (created_at AT TIME ZONE ''UTC''::text)) DESC, id DESC)",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "idx",
  "key": "inbox_items.inbox_stored_owner_page_idx",
  "expected": {
   "t": "inbox_items",
   "n": "inbox_stored_owner_page_idx",
   "d": "public.inbox_items USING btree (owner_id, source_item_type, COALESCE(source_received_at, (created_at AT TIME ZONE ''UTC''::text)) DESC, id DESC)",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "idx",
  "key": "inbox_items.inbox_stored_search_idx",
  "expected": {
   "t": "inbox_items",
   "n": "inbox_stored_search_idx",
   "d": "public.inbox_items USING gin (to_tsvector(''simple''::regconfig, ((((COALESCE(source_body, ''''::text) || '' ''::text) || COALESCE((source_projection ->> ''subject''::text), ''''::text)) || '' ''::text) || COALESCE((source_projection ->> ''sender''::text), ''''::text))))",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "idx",
  "key": "contacts.inbox_contact_scope_idx",
  "expected": {
   "t": "contacts",
   "n": "inbox_contact_scope_idx",
   "d": "public.contacts USING btree (assigned_to, id) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "idx",
  "key": "communication_events.inbox_reply_thread_idx",
  "expected": {
   "t": "communication_events",
   "n": "inbox_reply_thread_idx",
   "d": "public.communication_events USING btree (((metadata ->> ''nativeThreadId''::text)), created_at DESC) WHERE (direction = ''outbound''::text)",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "cons",
  "key": "crm_inbox_backfill_progress.crm_inbox_backfill_progress_pkey",
  "expected": {
   "t": "crm_inbox_backfill_progress",
   "n": "crm_inbox_backfill_progress_pkey",
   "d": "PRIMARY KEY (source)",
   "ok": true
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "func",
  "key": "crm_store_inbox_event(communication_events).crm_store_inbox_event",
  "expected": {
   "n": "crm_store_inbox_event",
   "t": "crm_store_inbox_event(communication_events)",
   "d": "f7414dfa9731f6ea6d559915a8f3b22e"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "func",
  "key": "crm_store_inbox_audit(audit_logs).crm_store_inbox_audit",
  "expected": {
   "n": "crm_store_inbox_audit",
   "t": "crm_store_inbox_audit(audit_logs)",
   "d": "cd0a0717072c70d394422c3fdefe3ad7"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "func",
  "key": "crm_store_inbox_trigger().crm_store_inbox_trigger",
  "expected": {
   "n": "crm_store_inbox_trigger",
   "t": "crm_store_inbox_trigger()",
   "d": "23f6865cbb3b3611160c56a61fecfae0"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "func",
  "key": "crm_store_inbox_chat(live_chats).crm_store_inbox_chat",
  "expected": {
   "n": "crm_store_inbox_chat",
   "t": "crm_store_inbox_chat(live_chats)",
   "d": "26f6605a3c6faafa7ea880345de0d225"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "func",
  "key": "crm_store_inbox_chat_trigger().crm_store_inbox_chat_trigger",
  "expected": {
   "n": "crm_store_inbox_chat_trigger",
   "t": "crm_store_inbox_chat_trigger()",
   "d": "b8d87c537f485ae744a58140568b8173"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "trig",
  "key": "communication_events.crm_store_inbox_canonical",
  "expected": {
   "t": "communication_events",
   "n": "crm_store_inbox_canonical",
   "d": "CREATE TRIGGER crm_store_inbox_canonical AFTER INSERT ON public.communication_events FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "trig",
  "key": "audit_logs.crm_store_inbox_audit",
  "expected": {
   "t": "audit_logs",
   "n": "crm_store_inbox_audit",
   "d": "CREATE TRIGGER crm_store_inbox_audit AFTER INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0454_stored_inbox",
  "kind": "trig",
  "key": "live_chat_messages.crm_store_inbox_chat_message",
  "expected": {
   "t": "live_chat_messages",
   "n": "crm_store_inbox_chat_message",
   "d": "CREATE TRIGGER crm_store_inbox_chat_message AFTER INSERT ON public.live_chat_messages FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_chat_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0455_message_visibility_lookup",
  "kind": "idx",
  "key": "communication_events.communication_events_send_identity_idx",
  "expected": {
   "t": "communication_events",
   "n": "communication_events_send_identity_idx",
   "d": "public.communication_events USING btree (((metadata #>> ''{sfp,sendId}''::text[]))) WHERE ((metadata #>> ''{sfp,sendId}''::text[]) IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0457_owner_identity_lookup",
  "kind": "idx",
  "key": "contacts.contacts_owner_identity_idx",
  "expected": {
   "t": "contacts",
   "n": "contacts_owner_identity_idx",
   "d": "public.contacts USING btree (lower(btrim(assigned_to))) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0457_owner_identity_lookup",
  "kind": "idx",
  "key": "deals.deals_owner_identity_idx",
  "expected": {
   "t": "deals",
   "n": "deals_owner_identity_idx",
   "d": "public.deals USING btree (lower(btrim(owner))) WHERE ((archived_at IS NULL) AND (record_class = ''production''::text))",
   "ok": true
  }
 },
 {
  "tag": "0458_pipeline_page_processing",
  "kind": "idx",
  "key": "mid_daily_stats.mid_stats_deal_mid_date_idx",
  "expected": {
   "t": "mid_daily_stats",
   "n": "mid_stats_deal_mid_date_idx",
   "d": "public.mid_daily_stats USING btree (deal_id, mid, date, fetched_at DESC, id DESC) INCLUDE (volume, tx_count, chargeback_count)",
   "ok": true
  }
 },
 {
  "tag": "0459_movement_period_lookup",
  "kind": "idx",
  "key": "crm_deal_movements.crm_deal_movement_period",
  "expected": {
   "t": "crm_deal_movements",
   "n": "crm_deal_movement_period",
   "d": "public.crm_deal_movements USING btree (recorded_at, deal_id, id)",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "tables",
  "key": "crm_deletion_holds",
  "expected": {
   "t": "crm_deletion_holds",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "tables",
  "key": "crm_user_trash",
  "expected": {
   "t": "crm_user_trash",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "tables",
  "key": "crm_deletion_audit",
  "expected": {
   "t": "crm_deletion_audit",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_holds.kind",
  "expected": {
   "t": "crm_deletion_holds",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_holds.record_key",
  "expected": {
   "t": "crm_deletion_holds",
   "n": "record_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_audit.kind",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "kind",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_audit.record_key",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "record_key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_audit.actor_id",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_audit.reason",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "reason",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_deletion_audit.deleted_at",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "deleted_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_user_trash.user_id",
  "expected": {
   "t": "crm_user_trash",
   "n": "user_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_user_trash.replacement_id",
  "expected": {
   "t": "crm_user_trash",
   "n": "replacement_id",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_user_trash.trashed_by",
  "expected": {
   "t": "crm_user_trash",
   "n": "trashed_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "columns",
  "key": "crm_user_trash.trashed_at",
  "expected": {
   "t": "crm_user_trash",
   "n": "trashed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "c92679b3a5f2d209d86c588ae97c31ed"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_deletion_holds.crm_deletion_holds_pkey",
  "expected": {
   "t": "crm_deletion_holds",
   "n": "crm_deletion_holds_pkey",
   "d": "PRIMARY KEY (kind, record_key)",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_deletion_audit.crm_deletion_audit_reason_check",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "crm_deletion_audit_reason_check",
   "d": "CHECK ((reason = ANY (ARRAY[''duplicate''::text, ''entered_in_error''::text, ''approved_request''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_deletion_audit.crm_deletion_audit_pkey",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "crm_deletion_audit_pkey",
   "d": "PRIMARY KEY (kind, record_key)",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_user_trash.crm_user_trash_check",
  "expected": {
   "t": "crm_user_trash",
   "n": "crm_user_trash_check",
   "d": "CHECK ((((user_id)::text <> (replacement_id)::text) AND ((user_id)::text <> (trashed_by)::text)))",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_user_trash.crm_user_trash_pkey",
  "expected": {
   "t": "crm_user_trash",
   "n": "crm_user_trash_pkey",
   "d": "PRIMARY KEY (user_id)",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_user_trash.crm_user_trash_user_id_fkey",
  "expected": {
   "t": "crm_user_trash",
   "n": "crm_user_trash_user_id_fkey",
   "d": "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_user_trash.crm_user_trash_replacement_id_fkey",
  "expected": {
   "t": "crm_user_trash",
   "n": "crm_user_trash_replacement_id_fkey",
   "d": "FOREIGN KEY (replacement_id) REFERENCES users(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "cons",
  "key": "crm_user_trash.crm_user_trash_trashed_by_fkey",
  "expected": {
   "t": "crm_user_trash",
   "n": "crm_user_trash_trashed_by_fkey",
   "d": "FOREIGN KEY (trashed_by) REFERENCES users(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "func",
  "key": "crm_deletion_protection().crm_deletion_protection",
  "expected": {
   "n": "crm_deletion_protection",
   "t": "crm_deletion_protection()",
   "d": "3cc49db09469013aeb2e51a06a7aa8e1"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "trig",
  "key": "crm_deletion_audit.crm_deletion_audit_guard",
  "expected": {
   "t": "crm_deletion_audit",
   "n": "crm_deletion_audit_guard",
   "d": "CREATE TRIGGER crm_deletion_audit_guard BEFORE DELETE OR UPDATE ON public.crm_deletion_audit FOR EACH ROW EXECUTE FUNCTION crm_deletion_protection()",
   "ok": "O"
  }
 },
 {
  "tag": "0462_governed_deletion",
  "kind": "trig",
  "key": "users.crm_deleted_user_guard",
  "expected": {
   "t": "users",
   "n": "crm_deleted_user_guard",
   "d": "CREATE TRIGGER crm_deleted_user_guard BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION crm_deletion_protection()",
   "ok": "O"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "tables",
  "key": "crm_bulk_review_jobs",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.actor_id",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "actor_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.run_id",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "run_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.command_id",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "command_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.next_row",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "next_row",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.results",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "results",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.state",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "7c86ea6e5094355ad44b6867fa51b433"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "columns",
  "key": "crm_bulk_review_jobs.updated_at",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "cons",
  "key": "crm_bulk_review_jobs.crm_bulk_review_jobs_actor_id_command_id_key",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "crm_bulk_review_jobs_actor_id_command_id_key",
   "d": "UNIQUE (actor_id, command_id)",
   "ok": true
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "cons",
  "key": "crm_bulk_review_jobs.crm_bulk_review_jobs_next_row_check",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "crm_bulk_review_jobs_next_row_check",
   "d": "CHECK ((next_row >= 0))",
   "ok": true
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "cons",
  "key": "crm_bulk_review_jobs.crm_bulk_review_jobs_state_check",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "crm_bulk_review_jobs_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''queued''::text, ''complete''::text, ''interrupted''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0463_bulk_review_jobs",
  "kind": "cons",
  "key": "crm_bulk_review_jobs.crm_bulk_review_jobs_pkey",
  "expected": {
   "t": "crm_bulk_review_jobs",
   "n": "crm_bulk_review_jobs_pkey",
   "d": "PRIMARY KEY (actor_id, run_id)",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "tables",
  "key": "agent_split_approvals",
  "expected": {
   "t": "agent_split_approvals",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.id",
  "expected": {
   "t": "agent_split_approvals",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.agent_id",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.expected_updated_at",
  "expected": {
   "t": "agent_split_approvals",
   "n": "expected_updated_at",
   "typ": "timestamp without time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.old_percent",
  "expected": {
   "t": "agent_split_approvals",
   "n": "old_percent",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.proposed_percent",
  "expected": {
   "t": "agent_split_approvals",
   "n": "proposed_percent",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.requested_by",
  "expected": {
   "t": "agent_split_approvals",
   "n": "requested_by",
   "typ": "character varying",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.requester_version",
  "expected": {
   "t": "agent_split_approvals",
   "n": "requester_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.approved_by",
  "expected": {
   "t": "agent_split_approvals",
   "n": "approved_by",
   "typ": "character varying",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.approved_at",
  "expected": {
   "t": "agent_split_approvals",
   "n": "approved_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.consumed_at",
  "expected": {
   "t": "agent_split_approvals",
   "n": "consumed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.requested_at",
  "expected": {
   "t": "agent_split_approvals",
   "n": "requested_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "columns",
  "key": "agent_split_approvals.expires_at",
  "expected": {
   "t": "agent_split_approvals",
   "n": "expires_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "52f56d851e31d9052faeaa7545231ba9"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "idx",
  "key": "agent_split_approvals.agent_split_approvals_agent",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_agent",
   "d": "public.agent_split_approvals USING btree (agent_id, requested_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "cons",
  "key": "agent_split_approvals.agent_split_approvals_proposed_percent_check",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_proposed_percent_check",
   "d": "CHECK (((proposed_percent >= 0) AND (proposed_percent <= 100)))",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "cons",
  "key": "agent_split_approvals.agent_split_approvals_check",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_check",
   "d": "CHECK (((approved_by IS NULL) OR ((approved_by)::text <> (requested_by)::text)))",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "cons",
  "key": "agent_split_approvals.agent_split_approvals_pkey",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "cons",
  "key": "agent_split_approvals.agent_split_approvals_agent_id_fkey",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_agent_id_fkey",
   "d": "FOREIGN KEY (agent_id) REFERENCES agents(id)",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "cons",
  "key": "agent_split_approvals.agent_split_approvals_requested_by_fkey",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_requested_by_fkey",
   "d": "FOREIGN KEY (requested_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "cons",
  "key": "agent_split_approvals.agent_split_approvals_approved_by_fkey",
  "expected": {
   "t": "agent_split_approvals",
   "n": "agent_split_approvals_approved_by_fkey",
   "d": "FOREIGN KEY (approved_by) REFERENCES users(id)",
   "ok": true
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "func",
  "key": "enforce_agent_split_approval().enforce_agent_split_approval",
  "expected": {
   "n": "enforce_agent_split_approval",
   "t": "enforce_agent_split_approval()",
   "d": "aa073567f676b0b74f9a5b004527c5d1"
  }
 },
 {
  "tag": "0464_agent_split_second_approval",
  "kind": "trig",
  "key": "agents.agents_split_second_approval",
  "expected": {
   "t": "agents",
   "n": "agents_split_second_approval",
   "d": "CREATE TRIGGER agents_split_second_approval BEFORE UPDATE OF commission_split_percent ON public.agents FOR EACH ROW EXECUTE FUNCTION enforce_agent_split_approval()",
   "ok": "O"
  }
 },
 {
  "tag": "0466_voicemail_inbox",
  "kind": "func",
  "key": "crm_store_inbox_voicemail(communication_events).crm_store_inbox_voicemail",
  "expected": {
   "n": "crm_store_inbox_voicemail",
   "t": "crm_store_inbox_voicemail(communication_events)",
   "d": "306415aa5ce28c6f234fc213d6072a0a"
  }
 },
 {
  "tag": "0466_voicemail_inbox",
  "kind": "func",
  "key": "crm_store_inbox_voicemail_trigger().crm_store_inbox_voicemail_trigger",
  "expected": {
   "n": "crm_store_inbox_voicemail_trigger",
   "t": "crm_store_inbox_voicemail_trigger()",
   "d": "e27014a7f97f8d6cddf964c411092b16"
  }
 },
 {
  "tag": "0466_voicemail_inbox",
  "kind": "trig",
  "key": "communication_events.crm_store_inbox_voicemail",
  "expected": {
   "t": "communication_events",
   "n": "crm_store_inbox_voicemail",
   "d": "CREATE TRIGGER crm_store_inbox_voicemail AFTER INSERT ON public.communication_events FOR EACH ROW EXECUTE FUNCTION crm_store_inbox_voicemail_trigger()",
   "ok": "O"
  }
 },
 {
  "tag": "0469_recent_list_lookups",
  "kind": "idx",
  "key": "ghl_activity_log.ghl_activity_log_created_at_idx",
  "expected": {
   "t": "ghl_activity_log",
   "n": "ghl_activity_log_created_at_idx",
   "d": "public.ghl_activity_log USING btree (created_at DESC, id DESC)",
   "ok": true
  }
 },
 {
  "tag": "0469_recent_list_lookups",
  "kind": "idx",
  "key": "ghl_activity_log.ghl_activity_log_contact_created_at_idx",
  "expected": {
   "t": "ghl_activity_log",
   "n": "ghl_activity_log_contact_created_at_idx",
   "d": "public.ghl_activity_log USING btree (contact_id, created_at DESC) WHERE (contact_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0469_recent_list_lookups",
  "kind": "idx",
  "key": "sunbiz_entities.sunbiz_entities_priority_order_idx",
  "expected": {
   "t": "sunbiz_entities",
   "n": "sunbiz_entities_priority_order_idx",
   "d": "public.sunbiz_entities USING btree ((\nCASE score\n    WHEN ''hot''::text THEN 1\n    WHEN ''warm''::text THEN 2\n    WHEN ''cold''::text THEN 3\n    ELSE 4\nEND), enriched_at DESC NULLS LAST, created_at DESC, id DESC)",
   "ok": true
  }
 },
 {
  "tag": "0469_recent_list_lookups",
  "kind": "idx",
  "key": "businesses.businesses_canonical_recent_idx",
  "expected": {
   "t": "businesses",
   "n": "businesses_canonical_recent_idx",
   "d": "public.businesses USING btree (created_at DESC, id DESC) WHERE (record_class = ''canonical''::text)",
   "ok": true
  }
 },
 {
  "tag": "0470_contact_company_lookup",
  "kind": "idx",
  "key": "contacts.contacts_company_website_idx",
  "expected": {
   "t": "contacts",
   "n": "contacts_company_website_idx",
   "d": "public.contacts USING btree (crm_identity_domain(website)) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0470_contact_company_lookup",
  "kind": "idx",
  "key": "contacts.contacts_company_email_host_idx",
  "expected": {
   "t": "contacts",
   "n": "contacts_company_email_host_idx",
   "d": "public.contacts USING btree (lower(split_part(btrim(email), ''@''::text, 2))) WHERE (archived_at IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "tables",
  "key": "business_industry_history",
  "expected": {
   "t": "business_industry_history",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "tables",
  "key": "business_industries",
  "expected": {
   "t": "business_industries",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "tables",
  "key": "industry_ai_requests",
  "expected": {
   "t": "industry_ai_requests",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.business_id",
  "expected": {
   "t": "business_industries",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.status",
  "expected": {
   "t": "business_industries",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.industry",
  "expected": {
   "t": "business_industries",
   "n": "industry",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.specialty",
  "expected": {
   "t": "business_industries",
   "n": "specialty",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.source",
  "expected": {
   "t": "business_industries",
   "n": "source",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.confidence",
  "expected": {
   "t": "business_industries",
   "n": "confidence",
   "typ": "numeric(4,3)",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.evidence_hash",
  "expected": {
   "t": "business_industries",
   "n": "evidence_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.rules_version",
  "expected": {
   "t": "business_industries",
   "n": "rules_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.ai_priority",
  "expected": {
   "t": "business_industries",
   "n": "ai_priority",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.ai_input_hash",
  "expected": {
   "t": "business_industries",
   "n": "ai_input_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.held_asked_hash",
  "expected": {
   "t": "business_industries",
   "n": "held_asked_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.reason_codes",
  "expected": {
   "t": "business_industries",
   "n": "reason_codes",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.evidence",
  "expected": {
   "t": "business_industries",
   "n": "evidence",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.site_domain",
  "expected": {
   "t": "business_industries",
   "n": "site_domain",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.site_state",
  "expected": {
   "t": "business_industries",
   "n": "site_state",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.site_types",
  "expected": {
   "t": "business_industries",
   "n": "site_types",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.site_content_hash",
  "expected": {
   "t": "business_industries",
   "n": "site_content_hash",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.site_checked_at",
  "expected": {
   "t": "business_industries",
   "n": "site_checked_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.ai_answer",
  "expected": {
   "t": "business_industries",
   "n": "ai_answer",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.decided_by",
  "expected": {
   "t": "business_industries",
   "n": "decided_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.held_attempts",
  "expected": {
   "t": "business_industries",
   "n": "held_attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.held_done",
  "expected": {
   "t": "business_industries",
   "n": "held_done",
   "typ": "boolean",
   "nn": true,
   "def": "68934a3e9455fa72420237eb05902327"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.site_attempts",
  "expected": {
   "t": "business_industries",
   "n": "site_attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.created_at",
  "expected": {
   "t": "business_industries",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industries.updated_at",
  "expected": {
   "t": "business_industries",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industry_history.business_id",
  "expected": {
   "t": "business_industry_history",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industry_history.before",
  "expected": {
   "t": "business_industry_history",
   "n": "before",
   "typ": "jsonb",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industry_history.after",
  "expected": {
   "t": "business_industry_history",
   "n": "after",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industry_history.actor",
  "expected": {
   "t": "business_industry_history",
   "n": "actor",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industry_history.id",
  "expected": {
   "t": "business_industry_history",
   "n": "id",
   "typ": "bigint",
   "nn": true,
   "def": "d31ffffe8885bcd43e38c8425a8a801e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "business_industry_history.created_at",
  "expected": {
   "t": "business_industry_history",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.step",
  "expected": {
   "t": "industry_ai_requests",
   "n": "step",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.model",
  "expected": {
   "t": "industry_ai_requests",
   "n": "model",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.business_count",
  "expected": {
   "t": "industry_ai_requests",
   "n": "business_count",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.reserved_micros",
  "expected": {
   "t": "industry_ai_requests",
   "n": "reserved_micros",
   "typ": "bigint",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.settled_micros",
  "expected": {
   "t": "industry_ai_requests",
   "n": "settled_micros",
   "typ": "bigint",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.prompt_tokens",
  "expected": {
   "t": "industry_ai_requests",
   "n": "prompt_tokens",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.cached_tokens",
  "expected": {
   "t": "industry_ai_requests",
   "n": "cached_tokens",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.completion_tokens",
  "expected": {
   "t": "industry_ai_requests",
   "n": "completion_tokens",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.error_code",
  "expected": {
   "t": "industry_ai_requests",
   "n": "error_code",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.provider_reference",
  "expected": {
   "t": "industry_ai_requests",
   "n": "provider_reference",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.completed_at",
  "expected": {
   "t": "industry_ai_requests",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.id",
  "expected": {
   "t": "industry_ai_requests",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.state",
  "expected": {
   "t": "industry_ai_requests",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "96b666e63f65c9aefc87f3cea8441f38"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "columns",
  "key": "industry_ai_requests.created_at",
  "expected": {
   "t": "industry_ai_requests",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "idx",
  "key": "business_industry_history.business_industry_history_business_idx",
  "expected": {
   "t": "business_industry_history",
   "n": "business_industry_history_business_idx",
   "d": "public.business_industry_history USING btree (business_id, id)",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "idx",
  "key": "business_industries.business_industries_ai_queue_idx",
  "expected": {
   "t": "business_industries",
   "n": "business_industries_ai_queue_idx",
   "d": "public.business_industries USING btree (ai_priority, business_id) WHERE ((status = ANY (ARRAY[''unresolved''::text, ''no_evidence''::text])) AND (ai_priority IS NOT NULL))",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "idx",
  "key": "business_industries.business_industries_industry_idx",
  "expected": {
   "t": "business_industries",
   "n": "business_industries_industry_idx",
   "d": "public.business_industries USING btree (industry, business_id) WHERE (status = ''assigned''::text)",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "idx",
  "key": "industry_ai_requests.industry_ai_requests_created_idx",
  "expected": {
   "t": "industry_ai_requests",
   "n": "industry_ai_requests_created_idx",
   "d": "public.industry_ai_requests USING btree (created_at)",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "business_industries.business_industries_status_check",
  "expected": {
   "t": "business_industries",
   "n": "business_industries_status_check",
   "d": "CHECK ((status = ANY (ARRAY[''assigned''::text, ''held''::text, ''unresolved''::text, ''no_evidence''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "business_industries.business_industries_assigned_check",
  "expected": {
   "t": "business_industries",
   "n": "business_industries_assigned_check",
   "d": "CHECK ((((status = ''assigned''::text) = (industry IS NOT NULL)) AND ((status <> ''assigned''::text) OR ((source IS NOT NULL) AND (confidence IS NOT NULL)))))",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "business_industries.business_industries_pkey",
  "expected": {
   "t": "business_industries",
   "n": "business_industries_pkey",
   "d": "PRIMARY KEY (business_id)",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "business_industries.business_industries_business_id_fkey",
  "expected": {
   "t": "business_industries",
   "n": "business_industries_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "business_industry_history.business_industry_history_pkey",
  "expected": {
   "t": "business_industry_history",
   "n": "business_industry_history_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "industry_ai_requests.industry_ai_requests_step_check",
  "expected": {
   "t": "industry_ai_requests",
   "n": "industry_ai_requests_step_check",
   "d": "CHECK ((step = ANY (ARRAY[''held''::text, ''website''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "industry_ai_requests.industry_ai_requests_state_check",
  "expected": {
   "t": "industry_ai_requests",
   "n": "industry_ai_requests_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''reserved''::text, ''settled''::text, ''released''::text, ''unclear''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "industry_ai_requests.industry_ai_requests_amount_check",
  "expected": {
   "t": "industry_ai_requests",
   "n": "industry_ai_requests_amount_check",
   "d": "CHECK (((reserved_micros > 0) AND ((settled_micros IS NULL) OR (settled_micros >= 0))))",
   "ok": true
  }
 },
 {
  "tag": "0472_business_industry",
  "kind": "cons",
  "key": "industry_ai_requests.industry_ai_requests_pkey",
  "expected": {
   "t": "industry_ai_requests",
   "n": "industry_ai_requests_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "tables",
  "key": "website_email_checks",
  "expected": {
   "t": "website_email_checks",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "free_discovery_candidates.email_kind",
  "expected": {
   "t": "free_discovery_candidates",
   "n": "email_kind",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "free_discovery_candidates.evidence_kind",
  "expected": {
   "t": "free_discovery_candidates",
   "n": "evidence_kind",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "free_discovery_candidates.source_url",
  "expected": {
   "t": "free_discovery_candidates",
   "n": "source_url",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.business_id",
  "expected": {
   "t": "website_email_checks",
   "n": "business_id",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.domain",
  "expected": {
   "t": "website_email_checks",
   "n": "domain",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.rule_version",
  "expected": {
   "t": "website_email_checks",
   "n": "rule_version",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.outcome",
  "expected": {
   "t": "website_email_checks",
   "n": "outcome",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.generation_id",
  "expected": {
   "t": "website_email_checks",
   "n": "generation_id",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.claim_token",
  "expected": {
   "t": "website_email_checks",
   "n": "claim_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.claim_expires_at",
  "expected": {
   "t": "website_email_checks",
   "n": "claim_expires_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.last_attempt_at",
  "expected": {
   "t": "website_email_checks",
   "n": "last_attempt_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.next_retry_at",
  "expected": {
   "t": "website_email_checks",
   "n": "next_retry_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.completed_at",
  "expected": {
   "t": "website_email_checks",
   "n": "completed_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.status",
  "expected": {
   "t": "website_email_checks",
   "n": "status",
   "typ": "text",
   "nn": true,
   "def": "cfb8e2fe9f11087de83e3d7f7aaf8107"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.attempts",
  "expected": {
   "t": "website_email_checks",
   "n": "attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.emails_found",
  "expected": {
   "t": "website_email_checks",
   "n": "emails_found",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.emails_staged",
  "expected": {
   "t": "website_email_checks",
   "n": "emails_staged",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.pages_read",
  "expected": {
   "t": "website_email_checks",
   "n": "pages_read",
   "typ": "jsonb",
   "nn": true,
   "def": "8b4b2df56ad0773943ef9179742da01b"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.created_at",
  "expected": {
   "t": "website_email_checks",
   "n": "created_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "columns",
  "key": "website_email_checks.updated_at",
  "expected": {
   "t": "website_email_checks",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "idx",
  "key": "website_email_checks.website_email_checks_domain_idx",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_domain_idx",
   "d": "public.website_email_checks USING btree (domain)",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "idx",
  "key": "website_email_checks.website_email_checks_open_idx",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_open_idx",
   "d": "public.website_email_checks USING btree (status, next_retry_at) WHERE (status = ANY (ARRAY[''claimed''::text, ''retry''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "free_discovery_candidates.free_discovery_candidates_email_kind_chk",
  "expected": {
   "t": "free_discovery_candidates",
   "n": "free_discovery_candidates_email_kind_chk",
   "d": "CHECK ((email_kind = ANY (ARRAY[''business_inbox''::text, ''named_person''::text, ''provider_mailbox''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "free_discovery_candidates.free_discovery_candidates_evidence_kind_chk",
  "expected": {
   "t": "free_discovery_candidates",
   "n": "free_discovery_candidates_evidence_kind_chk",
   "d": "CHECK ((evidence_kind = ANY (ARRAY[''mailto''::text, ''visible_text''::text, ''jsonld''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "website_email_checks.website_email_checks_status_chk",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_status_chk",
   "d": "CHECK ((status = ANY (ARRAY[''claimed''::text, ''completed''::text, ''retry''::text, ''exhausted''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "website_email_checks.website_email_checks_outcome_chk",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_outcome_chk",
   "d": "CHECK ((outcome = ANY (ARRAY[''emails_found''::text, ''no_email''::text, ''site_unavailable''::text, ''temporary_failure''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "website_email_checks.website_email_checks_state_chk",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_state_chk",
   "d": "CHECK ((((status <> ''claimed''::text) OR ((claim_token IS NOT NULL) AND (claim_expires_at IS NOT NULL))) AND ((status <> ''retry''::text) OR (next_retry_at IS NOT NULL)) AND ((status <> ''completed''::text) OR ((completed_at IS NOT NULL) AND (outcome = ANY (ARRAY[''emails_found''::text, ''no_email''::text, ''site_unavailable''::text]))))))",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "website_email_checks.website_email_checks_pkey",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_pkey",
   "d": "PRIMARY KEY (business_id, domain)",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "website_email_checks.website_email_checks_business_id_fkey",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_business_id_fkey",
   "d": "FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE",
   "ok": true
  }
 },
 {
  "tag": "0473_website_email_checks",
  "kind": "cons",
  "key": "website_email_checks.website_email_checks_generation_id_fkey",
  "expected": {
   "t": "website_email_checks",
   "n": "website_email_checks_generation_id_fkey",
   "d": "FOREIGN KEY (generation_id) REFERENCES free_discovery_generations(id) ON DELETE SET NULL",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "tables",
  "key": "email_check_results",
  "expected": {
   "t": "email_check_results",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "tables",
  "key": "nationwide_email_check_runs",
  "expected": {
   "t": "nationwide_email_check_runs",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "email_check_results.operation_id",
  "expected": {
   "t": "email_check_results",
   "n": "operation_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "email_check_results.email_token_hash",
  "expected": {
   "t": "email_check_results",
   "n": "email_token_hash",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "email_check_results.label",
  "expected": {
   "t": "email_check_results",
   "n": "label",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "email_check_results.provider_status",
  "expected": {
   "t": "email_check_results",
   "n": "provider_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "email_check_results.provider_sub_status",
  "expected": {
   "t": "email_check_results",
   "n": "provider_sub_status",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "email_check_results.checked_at",
  "expected": {
   "t": "email_check_results",
   "n": "checked_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.credit_limit",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "credit_limit",
   "typ": "integer",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.stop_reason",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "stop_reason",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.started_by",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "started_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.finished_at",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "finished_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.id",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "id",
   "typ": "uuid",
   "nn": true,
   "def": "f3b72bb359a50b640590970a2ab8e514"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.state",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "412b424d07d3e1e0d1cf66fe0bdfee56"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.credits_used",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "credits_used",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.processed",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "processed",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.started_at",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "started_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "columns",
  "key": "nationwide_email_check_runs.updated_at",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "idx",
  "key": "email_check_results.email_check_results_address_idx",
  "expected": {
   "t": "email_check_results",
   "n": "email_check_results_address_idx",
   "d": "public.email_check_results USING btree (email_token_hash, checked_at DESC)",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "idx",
  "key": "nationwide_email_check_runs.nationwide_email_check_runs_single_uidx",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "nationwide_email_check_runs_single_uidx",
   "d": "UNIQUE public.nationwide_email_check_runs USING btree (state) WHERE (state = ''running''::text)",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "idx",
  "key": "provider_operations.provider_operations_zerobounce_day_idx",
  "expected": {
   "t": "provider_operations",
   "n": "provider_operations_zerobounce_day_idx",
   "d": "public.provider_operations USING btree (created_at) WHERE (provider = ''zerobounce''::text)",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "email_check_results.email_check_results_hash_check",
  "expected": {
   "t": "email_check_results",
   "n": "email_check_results_hash_check",
   "d": "CHECK ((email_token_hash ~ ''^[a-f0-9]{64}$''::text))",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "email_check_results.email_check_results_label_check",
  "expected": {
   "t": "email_check_results",
   "n": "email_check_results_label_check",
   "d": "CHECK ((label = ANY (ARRAY[''valid''::text, ''shared_inbox''::text, ''catch_all''::text, ''unknown''::text, ''invalid''::text, ''spam_trap''::text, ''abuse''::text, ''disposable''::text, ''global_suppression''::text, ''do_not_mail''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "email_check_results.email_check_results_pkey",
  "expected": {
   "t": "email_check_results",
   "n": "email_check_results_pkey",
   "d": "PRIMARY KEY (operation_id)",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "email_check_results.email_check_results_operation_id_fkey",
  "expected": {
   "t": "email_check_results",
   "n": "email_check_results_operation_id_fkey",
   "d": "FOREIGN KEY (operation_id) REFERENCES provider_operations(id) ON DELETE RESTRICT",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "nationwide_email_check_runs.nationwide_email_check_runs_state_check",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "nationwide_email_check_runs_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''running''::text, ''finished''::text, ''stopped''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "nationwide_email_check_runs.nationwide_email_check_runs_limit_check",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "nationwide_email_check_runs_limit_check",
   "d": "CHECK ((credit_limit > 0))",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "nationwide_email_check_runs.nationwide_email_check_runs_used_check",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "nationwide_email_check_runs_used_check",
   "d": "CHECK (((credits_used >= 0) AND (credits_used <= credit_limit)))",
   "ok": true
  }
 },
 {
  "tag": "0474_email_check_results",
  "kind": "cons",
  "key": "nationwide_email_check_runs.nationwide_email_check_runs_pkey",
  "expected": {
   "t": "nationwide_email_check_runs",
   "n": "nationwide_email_check_runs_pkey",
   "d": "PRIMARY KEY (id)",
   "ok": true
  }
 },
 {
  "tag": "0475_waiting_geography_indexes",
  "kind": "idx",
  "key": "sfp_classification_items.sfp_classification_items_waiting_idx",
  "expected": {
   "t": "sfp_classification_items",
   "n": "sfp_classification_items_waiting_idx",
   "d": "public.sfp_classification_items USING btree (business_id, created_at) WHERE (state = ''skipped''::text)",
   "ok": true
  }
 },
 {
  "tag": "0475_waiting_geography_indexes",
  "kind": "idx",
  "key": "business_locations.business_locations_business_idx",
  "expected": {
   "t": "business_locations",
   "n": "business_locations_business_idx",
   "d": "public.business_locations USING btree (business_id)",
   "ok": true
  }
 },
 {
  "tag": "0475_waiting_geography_indexes",
  "kind": "idx",
  "key": "contacts.idx_contacts_business_id",
  "expected": {
   "t": "contacts",
   "n": "idx_contacts_business_id",
   "d": "public.contacts USING btree (business_id)",
   "ok": true
  }
 },
 {
  "tag": "0476_statement_and_payout_unique_rules",
  "kind": "idx",
  "key": "merchant_residuals.merchant_residuals_import_mid_unique",
  "expected": {
   "t": "merchant_residuals",
   "n": "merchant_residuals_import_mid_unique",
   "d": "UNIQUE public.merchant_residuals USING btree (import_id, merchant_mid) WHERE (import_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0476_statement_and_payout_unique_rules",
  "kind": "idx",
  "key": "agent_payouts.agent_payouts_agent_period_no_partner_unique",
  "expected": {
   "t": "agent_payouts",
   "n": "agent_payouts_agent_period_no_partner_unique",
   "d": "UNIQUE public.agent_payouts USING btree (agent_user_id, period_month) WHERE (partner_org_id IS NULL)",
   "ok": true
  }
 },
 {
  "tag": "0476_statement_and_payout_unique_rules",
  "kind": "idx",
  "key": "agent_payouts.agent_payouts_agent_period_partner_unique",
  "expected": {
   "t": "agent_payouts",
   "n": "agent_payouts_agent_period_partner_unique",
   "d": "UNIQUE public.agent_payouts USING btree (agent_user_id, period_month, partner_org_id) WHERE (partner_org_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0477_statement_currency",
  "kind": "columns",
  "key": "residual_imports.currency",
  "expected": {
   "t": "residual_imports",
   "n": "currency",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0477_statement_currency",
  "kind": "columns",
  "key": "residual_imports.file_sha256",
  "expected": {
   "t": "residual_imports",
   "n": "file_sha256",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "tables",
  "key": "growth_playbook_entries",
  "expected": {
   "t": "growth_playbook_entries",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "columns",
  "key": "growth_playbook_entries.key",
  "expected": {
   "t": "growth_playbook_entries",
   "n": "key",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "columns",
  "key": "growth_playbook_entries.value",
  "expected": {
   "t": "growth_playbook_entries",
   "n": "value",
   "typ": "jsonb",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "columns",
  "key": "growth_playbook_entries.updated_by",
  "expected": {
   "t": "growth_playbook_entries",
   "n": "updated_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "columns",
  "key": "growth_playbook_entries.version",
  "expected": {
   "t": "growth_playbook_entries",
   "n": "version",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "columns",
  "key": "growth_playbook_entries.updated_at",
  "expected": {
   "t": "growth_playbook_entries",
   "n": "updated_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0478_growth_playbook_entries",
  "kind": "cons",
  "key": "growth_playbook_entries.growth_playbook_entries_pkey",
  "expected": {
   "t": "growth_playbook_entries",
   "n": "growth_playbook_entries_pkey",
   "d": "PRIMARY KEY (key)",
   "ok": true
  }
 },
 {
  "tag": "0479_one_partner_record",
  "kind": "columns",
  "key": "partner_organizations.partner_id",
  "expected": {
   "t": "partner_organizations",
   "n": "partner_id",
   "typ": "integer",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0479_one_partner_record",
  "kind": "columns",
  "key": "partners.partner_type_before_merge",
  "expected": {
   "t": "partners",
   "n": "partner_type_before_merge",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0479_one_partner_record",
  "kind": "idx",
  "key": "partner_organizations.partner_organizations_partner_id_uidx",
  "expected": {
   "t": "partner_organizations",
   "n": "partner_organizations_partner_id_uidx",
   "d": "UNIQUE public.partner_organizations USING btree (partner_id) WHERE (partner_id IS NOT NULL)",
   "ok": true
  }
 },
 {
  "tag": "0480_statement_overlap_choice",
  "kind": "columns",
  "key": "residual_imports.overlap_choice",
  "expected": {
   "t": "residual_imports",
   "n": "overlap_choice",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "tables",
  "key": "meta_website_delivery",
  "expected": {
   "t": "meta_website_delivery",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.event_name",
  "expected": {
   "t": "meta_website_delivery",
   "n": "event_name",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.event_id",
  "expected": {
   "t": "meta_website_delivery",
   "n": "event_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.lease_token",
  "expected": {
   "t": "meta_website_delivery",
   "n": "lease_token",
   "typ": "uuid",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.lease_until",
  "expected": {
   "t": "meta_website_delivery",
   "n": "lease_until",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.delivered_at",
  "expected": {
   "t": "meta_website_delivery",
   "n": "delivered_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.first_attempt",
  "expected": {
   "t": "meta_website_delivery",
   "n": "first_attempt",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.attempts",
  "expected": {
   "t": "meta_website_delivery",
   "n": "attempts",
   "typ": "integer",
   "nn": true,
   "def": "c4ca4238a0b923820dcc509a6f75849b"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "columns",
  "key": "meta_website_delivery.last_result",
  "expected": {
   "t": "meta_website_delivery",
   "n": "last_result",
   "typ": "text",
   "nn": true,
   "def": "f7fe7b937795c0602892a5c29e9eb60e"
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "idx",
  "key": "meta_website_delivery.meta_website_delivery_created",
  "expected": {
   "t": "meta_website_delivery",
   "n": "meta_website_delivery_created",
   "d": "public.meta_website_delivery USING btree (first_attempt)",
   "ok": true
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "cons",
  "key": "meta_website_delivery.meta_website_delivery_event_name_check",
  "expected": {
   "t": "meta_website_delivery",
   "n": "meta_website_delivery_event_name_check",
   "d": "CHECK ((event_name = ANY (ARRAY[''PageView''::text, ''Lead''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0481_meta_website_delivery",
  "kind": "cons",
  "key": "meta_website_delivery.meta_website_delivery_pkey",
  "expected": {
   "t": "meta_website_delivery",
   "n": "meta_website_delivery_pkey",
   "d": "PRIMARY KEY (event_name, event_id)",
   "ok": true
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "tables",
  "key": "meta_crm_feedback",
  "expected": {
   "t": "meta_crm_feedback",
   "k": "r",
   "r": false
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.request_id",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "request_id",
   "typ": "uuid",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.stage",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "stage",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.event_id",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "event_id",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.occurred_at",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "occurred_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.reviewed_by",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "reviewed_by",
   "typ": "text",
   "nn": true,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.sent_at",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "sent_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.cancelled_by",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "cancelled_by",
   "typ": "text",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.cancelled_at",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "cancelled_at",
   "typ": "timestamp with time zone",
   "nn": false,
   "def": "d41d8cd98f00b204e9800998ecf8427e"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.reviewed_at",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "reviewed_at",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.state",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "state",
   "typ": "text",
   "nn": true,
   "def": "3d0c12821e68f0fc31291c72ad568aa9"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.attempts",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "attempts",
   "typ": "integer",
   "nn": true,
   "def": "cfcd208495d565ef66e7dff9f98764da"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "columns",
  "key": "meta_crm_feedback.next_attempt",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "next_attempt",
   "typ": "timestamp with time zone",
   "nn": true,
   "def": "75230039beb12ce952f24927f2bfa2f2"
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "idx",
  "key": "meta_crm_feedback.meta_crm_due",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "meta_crm_due",
   "d": "public.meta_crm_feedback USING btree (next_attempt) WHERE (state = ANY (ARRAY[''pending''::text, ''retry''::text]))",
   "ok": true
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "cons",
  "key": "meta_crm_feedback.meta_crm_feedback_stage_check",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "meta_crm_feedback_stage_check",
   "d": "CHECK ((stage = ANY (ARRAY[''Contacted''::text, ''QualifiedLead''::text, ''ApplicationSubmitted''::text, ''Approved''::text, ''ConvertedLead''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "cons",
  "key": "meta_crm_feedback.meta_crm_feedback_state_check",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "meta_crm_feedback_state_check",
   "d": "CHECK ((state = ANY (ARRAY[''pending''::text, ''retry''::text, ''sent''::text, ''blocked''::text, ''failed''::text, ''cancelled''::text])))",
   "ok": true
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "cons",
  "key": "meta_crm_feedback.meta_crm_feedback_pkey",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "meta_crm_feedback_pkey",
   "d": "PRIMARY KEY (request_id, stage)",
   "ok": true
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "cons",
  "key": "meta_crm_feedback.meta_crm_feedback_event_id_key",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "meta_crm_feedback_event_id_key",
   "d": "UNIQUE (event_id)",
   "ok": true
  }
 },
 {
  "tag": "0483_meta_crm_feedback",
  "kind": "cons",
  "key": "meta_crm_feedback.meta_crm_feedback_request_id_fkey",
  "expected": {
   "t": "meta_crm_feedback",
   "n": "meta_crm_feedback_request_id_fkey",
   "d": "FOREIGN KEY (request_id) REFERENCES inbound_requests(id) ON DELETE CASCADE",
   "ok": true
  }
 }
]'::jsonb) AS x(tag text,kind text,key text,expected jsonb)), actual AS (SELECT 'tables' kind, to_jsonb(catalog_row) value FROM (SELECT relname AS t,relkind AS k,relrowsecurity AS r FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m','S')) catalog_row
UNION ALL
SELECT 'columns' kind, to_jsonb(catalog_row) value FROM (SELECT c.relname t,a.attname n,format_type(a.atttypid,a.atttypmod) typ,a.attnotnull nn,md5(coalesce(pg_get_expr(d.adbin,d.adrelid),'')) def FROM pg_class c JOIN pg_attribute a ON c.oid=a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','v','m') AND a.attnum>0 AND NOT a.attisdropped) catalog_row
UNION ALL
SELECT 'idx' kind, to_jsonb(catalog_row) value FROM (SELECT indrelid::regclass::text t,c.relname n,regexp_replace(pg_get_indexdef(i.indexrelid),'^CREATE (UNIQUE )?INDEX [^ ]+ ON ','\1') d,indisvalid AS ok FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE c.relnamespace='public'::regnamespace) catalog_row
UNION ALL
SELECT 'cons' kind, to_jsonb(catalog_row) value FROM (SELECT conrelid::regclass::text t,conname n,pg_get_constraintdef(oid) d,convalidated ok FROM pg_constraint WHERE connamespace='public'::regnamespace) catalog_row
UNION ALL
SELECT 'func' kind, to_jsonb(catalog_row) value FROM (SELECT proname n,oid::regprocedure::text t,md5(pg_get_functiondef(oid)) d FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind IN ('f','p')) catalog_row
UNION ALL
SELECT 'trig' kind, to_jsonb(catalog_row) value FROM (SELECT tgrelid::regclass::text t,tgname n,pg_get_triggerdef(t.oid) d,tgenabled ok FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE NOT tgisinternal AND c.relnamespace='public'::regnamespace) catalog_row
)
SELECT json_build_object('check','final_reference_contract','tag',e.tag,'kind',e.kind,'key',e.key,'status',CASE WHEN a.value IS NULL THEN 'absent' WHEN a.value=e.expected THEN 'exact_reference' ELSE 'different_requires_review' END,'expected',e.expected,'actual',a.value)::text FROM expected e LEFT JOIN actual a ON a.kind=e.kind AND (CASE WHEN e.kind='tables' THEN a.value->>'t' ELSE (a.value->>'t')||'.'||(a.value->>'n') END)=e.key ORDER BY e.tag,e.kind,e.key;
