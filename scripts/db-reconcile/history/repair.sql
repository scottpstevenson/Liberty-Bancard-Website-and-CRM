-- Transaction BODY only. Intentionally refuses to fabricate ledger history.
-- No ledger/schema/data mutation is justified by the supplied census alone.
-- Keep this refusal when composing the aggregate repair. A future, separately
-- reviewed remediation must use the actual current-state evidence and owners.
DO $history_reconciliation_guard$
BEGIN
  RAISE EXCEPTION USING
    ERRCODE='55000',
    MESSAGE='HISTORY_RECONCILIATION_UNRESOLVED',
    DETAIL='165 current journal pairs have no exact production ledger match; production seed/backfill evidence has not been queried. Retain all five extra rows.',
    HINT='Run history/verify.sql read-only against the authorized target. Do not replay historical SQL, rerun 0380 USING NULL, or insert completion hashes to suppress pending work.';
END
$history_reconciliation_guard$;
