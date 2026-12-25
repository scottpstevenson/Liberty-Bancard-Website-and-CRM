-- Offline review of existing evidence only. Missing markers cannot establish no charge.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '2s';
WITH attempts AS (
  SELECT operation_id, count(*) attempts, count(dispatch_marked_at) dispatches
  FROM provider_attempts GROUP BY operation_id
), evidence AS (
  SELECT o.provider, o.operation_type, o.billing_state, o.state,
    CASE WHEN a.dispatches > 1 THEN 'multiple dispatch markers'
         WHEN a.dispatches = 1 THEN 'dispatch marked'
         WHEN o.provider_request_id IS NOT NULL OR o.sfp_dispatch_receipt IS NOT NULL THEN 'request or receipt only'
         WHEN a.attempts > 0 THEN 'attempt without marker'
         ELSE 'no attempt record' END AS dispatch_evidence,
    CASE WHEN o.provider_request_id IS NOT NULL THEN 'request id recorded'
         WHEN o.sfp_dispatch_receipt IS NOT NULL THEN 'internal receipt only'
         ELSE 'no reference' END AS reference_type,
    CASE WHEN o.billing_state='ambiguous' THEN 'hold for charge evidence'
         WHEN o.billing_state='reserved' THEN 'hold for lease and charge evidence'
         ELSE 'inspect work state' END AS review_action
  FROM provider_operations o LEFT JOIN attempts a ON a.operation_id=o.id
  WHERE o.provider IN ('serper','outscraper','openai','apollo','zerobounce')
    AND (o.state IN ('pending','deferred','running') OR o.billing_state IN ('reserved','ambiguous'))
)
SELECT provider,operation_type,billing_state,state,dispatch_evidence,reference_type,review_action,
       count(*) operations, sum(count(*)) OVER () total_operations
FROM evidence GROUP BY 1,2,3,4,5,6,7 ORDER BY 1,2,3,4,5,6,7;
ROLLBACK;
