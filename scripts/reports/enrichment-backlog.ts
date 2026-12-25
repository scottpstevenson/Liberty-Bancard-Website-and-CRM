/** Emit SQL only. No application startup, database credentials or provider clients. */
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { domestic, prior, stagedScope } from "../../server/services/sfp-national-scope";

// A provider control timestamp can lag the ledger. Use per-provider maxima
// without multiplying operation rows when a request has multiple attempts.
const activity = sql`
WITH attempts AS (
 SELECT o.provider,max(a.dispatch_marked_at) last_dispatch,
 count(DISTINCT o.id) FILTER (WHERE a.dispatch_marked_at >= now()-interval '7 days') dispatched_7d
 FROM provider_operations o JOIN provider_attempts a ON a.operation_id=o.id
 GROUP BY o.provider
), ledger AS (
 SELECT provider,max(created_at) last_created,max(completed_at) last_completed
 FROM provider_operations GROUP BY provider
)
SELECT p.provider,c.enabled,c.circuit_state,c.last_completed_at AS control_completed,
 l.last_created,l.last_completed,a.last_dispatch,coalesce(a.dispatched_7d,0) AS operations_dispatched_7d
FROM (VALUES ('serper'),('outscraper'),('openai'),('apollo'),('zerobounce')) p(provider)
LEFT JOIN provider_controls c USING(provider)
LEFT JOIN ledger l USING(provider)
LEFT JOIN attempts a USING(provider)
ORDER BY p.provider`;

const provider = sql`
WITH work AS (
 SELECT provider, operation_type, state, billing_state,
   CASE WHEN billing_state='ambiguous' THEN 'hold: ambiguous billing'
        WHEN billing_state='reserved' THEN 'hold: reserved units'
        WHEN provider_request_id IS NOT NULL OR sfp_dispatch_receipt IS NOT NULL
          OR started_at IS NOT NULL OR attempt_count>0
          OR EXISTS (SELECT 1 FROM provider_attempts a WHERE a.operation_id=provider_operations.id)
          THEN 'review dispatch evidence'
        WHEN state='running' THEN 'check lease'
        WHEN cancel_requested_at IS NOT NULL THEN 'check cancellation'
        ELSE 'inspect queue before any retry' END AS review,
   CASE WHEN created_at > now() THEN 'future timestamp'
        WHEN created_at >= now()-interval '1 day' THEN 'under 1 day'
        WHEN created_at >= now()-interval '7 days' THEN '1-7 days'
        WHEN created_at >= now()-interval '30 days' THEN '7-30 days'
        ELSE '30+ days' END AS age
 FROM provider_operations
 WHERE provider IN ('serper','outscraper','openai','apollo','zerobounce')
 AND (state IN ('pending','deferred','running') OR billing_state IN ('reserved','ambiguous'))
)
SELECT provider,operation_type,state,billing_state,review,age,count(*) AS operations,
 sum(count(*)) over ()::bigint AS total_operations
FROM work GROUP BY 1,2,3,4,5,6 ORDER BY 1,2,3,4,5,6`;

// Evaluate the actual promotion scope first. Downstream explanations are
// diagnostic only. Collapse multiple contacts before counting a discovery.
const discovery = sql`
WITH staged AS MATERIALIZED (
 SELECT f.id,f.business_id,f.contact_id,f.field,f.normalized_value_hash,
   (${stagedScope("f")}) IS TRUE AS in_scope
 FROM free_discovery_candidates f WHERE f.disposition='staged'
), people AS MATERIALIZED (
 SELECT c.business_id,c.id,
   encode(sha256(convert_to('email','UTF8')||decode('00','hex')||
     convert_to(lower(trim(c.email)),'UTF8')),'hex') token,
   ${prior} AS contacted,
   EXISTS(SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id
     AND d.business_id=c.business_id AND d.decision='verified' AND d.superseded_at IS NULL) verified
 FROM contacts c WHERE c.business_id IN (SELECT business_id FROM staged)
), evidence AS (
 SELECT s.id,count(p.id) at_business,
   count(p.id) FILTER (WHERE p.token=s.normalized_value_hash) address_matches,
   count(p.id) FILTER (WHERE p.token=s.normalized_value_hash AND
      (s.contact_id IS NULL OR s.contact_id=p.id)) linked,
   count(p.id) FILTER (WHERE p.verified AND p.token=s.normalized_value_hash AND
      (s.contact_id IS NULL OR s.contact_id=p.id)) verified,
   bool_or(p.verified AND p.contacted AND p.token=s.normalized_value_hash AND (s.contact_id IS NULL OR s.contact_id=p.id)) contacted
 FROM staged s LEFT JOIN people p ON p.business_id=s.business_id
 WHERE NOT s.in_scope GROUP BY s.id
), reasons AS (
 SELECT s.in_scope,
 CASE WHEN s.in_scope THEN 'in current scope'
      WHEN s.field IS DISTINCT FROM 'email' THEN 'other discovery field'
      WHEN b.id IS NULL THEN 'missing business'
      WHEN (${domestic}) IS NOT TRUE THEN 'business, geography or program hold'
      WHEN e.at_business=0 THEN 'no contact linked to business'
      WHEN e.address_matches=0 THEN 'email absent on linked contacts'
      WHEN e.linked=0 THEN 'contact mismatch for existing address'
      WHEN e.verified=0 THEN 'missing verified association'
      WHEN e.contacted THEN 'previously contacted'
      ELSE 'other identity, suppression or policy hold' END AS reason
 FROM staged s LEFT JOIN businesses b ON b.id=s.business_id LEFT JOIN evidence e ON e.id=s.id
)
SELECT in_scope,reason,count(*) AS candidates,sum(count(*)) over ()::bigint AS total_staged
FROM reasons GROUP BY 1,2 ORDER BY 1 DESC,2`;

const dialect = new PgDialect();
const statements = [activity, provider, discovery].map(q => {
  const result = dialect.sqlToQuery(q);
  if (result.params.length) throw new Error("Expected static SQL");
  return result.sql;
});
console.log(["BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
  "SET LOCAL statement_timeout='90s'", "SET LOCAL lock_timeout='2s'",
  ...statements, "ROLLBACK"].join(";\n") + ";");
