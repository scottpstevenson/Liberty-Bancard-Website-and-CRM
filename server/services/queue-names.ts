/** Pure physical queue identity contract. Keep runtime initialization out. */
export const QUEUE_NAMES = {
  CRM_DIRECTORY_REFRESH: "crm-directory-refresh",
  CRM_CONTACT_HISTORY: "crm-contact-history",
  CRM_LOCAL_UPKEEP: "crm-local-upkeep",
  // Local reads plus two status rows. Never the sending `sla-checks` worker.
  CRM_DEADLINE_CHECKS: "crm-deadline-checks",
  // Refreshes the saved merchant directory and scores. Local materialized views only.
  GHL_SYNC: "ghl-sync",
  SLA_CHECKS: "sla-checks",
  SEQUENCES: "sequences",
  ENRICHMENT: "enrichment",
  FREE_ENRICHMENT_LANE: "free-enrichment-lane",
  DISCOVERY: "discovery",
  SCHEDULED_DISCOVERY: "scheduled-discovery",
  DIGESTS: "digests",
  MID_INGESTION: "mid-ingestion",
  ONBOARDING_REMINDER: "onboarding-reminder",
  ABANDONED_STATEMENT: "abandoned-statement",
  SYSTEM_AUDIT: "system-audit",
  DB_BACKUP: "db-backup",
  ENROLLMENT_RECOVERY: "enrollment-recovery",
  GHL_ENROLLMENT_RECOVERY: "ghl-enrollment-recovery",
  HEALTH_MONITOR: "health-monitor",
  EXECUTIVE_SNAPSHOT: "executive-snapshot",
  PIPELINE_SILENCE_CHECK: "pipeline-silence-check",
  PROPOSAL_FOLLOWUP: "proposal-followup",
  PARTNER_MONTHLY_DIGEST: "partner-monthly-digest",
  ACTIVATION_MONITOR: "activation-monitor",
  MERCHANT_SUCCESS: "merchant-success",
  WINBACK_OUTREACH: "winback-outreach",
  VOICEMAIL_SYNC: "voicemail-sync",
  POST_ENRICHMENT: "post-enrichment",
  ZEROBOUNCE_BATCH: "zerobounce-batch-validate",
  STATEMENT_UPLOAD: "statement-upload",
  DEAL_STAGE_EFFECTS: "deal-stage-effects",
  CHARGEBACK_COMMANDS: "chargeback-commands",
  CRO03A_QUALIFICATION: "cro03a-qualification",
  CRO03C_LIVE: "cro03c-live",
  CRO02_OBSERVATION: "cro02-observation",
  SOURCE_REGISTRY_IMPORT: "source-registry-import",
  MASTER_LEAD_STAGER: "master-lead-stager",
  CRO08A_SCHEDULER: "cro08a-scheduler",
  CRO08A_PROCESSOR: "cro08a-processor",
  // Task #2001: isolated, no-send SFP campaign/sequence staging worker. Never
  // implies outreach, sequences, GHL, or any paid-provider capability.
  SFP_CAMPAIGN_STAGING: "sfp-campaign-staging",
  SFP_FREE_CLASSIFICATION: "sfp-free-classification",
  // Continuous outreach-readiness pipeline: rolling cohort rotation + bounded
  // Serper domain discovery, and bounded ZeroBounce validation. Both are
  // no-ops unless the program is active AND (for validation) the promotion
  // env flag is on; neither ever enrolls or sends.
  SFP_CONTINUOUS_DISCOVERY: "sfp-continuous-discovery",
  SFP_CONTINUOUS_VALIDATION: "sfp-continuous-validation",
  // Pure local retained-file recovery. Never waits behind provider discovery.
  CANONICAL_IMPORT_RECOVERY: "canonical-import-recovery",
  // Task #2002 completion: recurring driver for the resumable Sunbiz
  // full-backlog microbatch processor. Registered unconditionally but the
  // handler is a no-op unless an admin has set the run status to 'running'
  // (see server/services/sunbiz-full-backfill.ts) -- disabled by default.
  SUNBIZ_FULL_BACKFILL: "sunbiz-full-backfill",
  // Website email lifecycle lane: warm (non-cold) Gmail journeys for people who asked to hear from us. Registered
  // only under its own capability group; closed by default through the lane configuration revision.
  WEBSITE_EMAIL: "website-email",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
