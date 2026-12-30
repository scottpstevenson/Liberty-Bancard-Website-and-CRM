import { pool } from "../db";
import { SCORECARD_STEPS, type LeadScorecard, type ScorecardStep } from "../../shared/lead-scorecard";
import { calendarPurposeOf } from "./ghl-calendar-purpose";

/**
 * How far each lead got, read from the records each step already leaves. Nothing is written and nothing is inferred:
 * a step counts only from its own record, dated on or after the request.
 */
export async function readLeadScorecard(days: number): Promise<LeadScorecard> {
  // Account-management appointments are service calls for existing merchants, not sales calls.
  const calendars = (await pool.query("SELECT DISTINCT calendar_id FROM ghl_appointment_state")).rows.map(row => row.calendar_id as string | null);
  const service = calendars.filter((id): id is string => !!id && calendarPurposeOf(id) === "account");
  const { rows: [row] } = await pool.query(`
    WITH leads AS MATERIALIZED (
      SELECT c.id, nullif(btrim(c.ghl_contact_id),'') AS gid, min(r.source_received_at) AS at
      FROM inbound_requests r JOIN contacts c ON c.id=r.contact_id AND c.record_class='production'
      WHERE r.source_class='sales_request' AND r.lifecycle_state IN ('accepted','completed')
      GROUP BY c.id HAVING min(r.source_received_at) >= now()-make_interval(days=>$1)
    ), their_deals AS MATERIALIZED (
      SELECT l.id AS lead_id, l.at, d.id, nullif(btrim(d.mid),'') AS mid FROM leads l JOIN deals d ON d.contact_id=l.id AND d.record_class='production'
    ), appointments AS MATERIALIZED (
      SELECT l.id AS lead_id, a.status, a.start_time, a.created_at AT TIME ZONE 'UTC' AS booked_at
      FROM leads l JOIN ghl_appointment_state a ON a.ghl_contact_id=l.gid
      WHERE coalesce(a.start_time, a.last_event_at) >= l.at AND NOT (coalesce(a.calendar_id,'')=ANY($2::text[]))
    ), reached AS (
      SELECT l.id, l.at,
        (SELECT min(t.at) FROM (
          SELECT e.created_at AT TIME ZONE 'UTC' AS at FROM communication_events e WHERE e.contact_id=l.id AND e.direction='outbound'
            AND (e.sent_by='human' OR e.metadata ?| ARRAY['sentByUserId','repliedBy','loggedByUserId']) AND e.status NOT IN ('failed','skipped','bounced')
          UNION ALL SELECT k.created_at AT TIME ZONE 'UTC' FROM call_logs k WHERE k.contact_id=l.id AND coalesce(k.direction,'outbound')='outbound' AND k.outcome IS DISTINCT FROM 'SMS Draft'
          -- The owner's own mailbox: only the time is used, never who or what.
          UNION ALL SELECT m.occurred_at FROM crm_communication_receipts m WHERE m.source='gmail' AND m.direction='outbound' AND m.payload->>'historyVersion'='1' AND m.payload->>'contactId'=l.id::text
        ) t WHERE t.at>=l.at) AS replied,
        (SELECT min(greatest(a.booked_at,l.at)) FROM appointments a WHERE a.lead_id=l.id) AS booked,
        (SELECT min(a.start_time) FROM appointments a WHERE a.lead_id=l.id AND a.status='showed') AS showed,
        (SELECT min(coalesce(s.completed_at,s.created_at)) FROM statement_upload_commands s
          WHERE s.document_id IS NOT NULL AND (s.contact_id=l.id OR s.deal_id IN (SELECT id FROM their_deals WHERE lead_id=l.id)) AND coalesce(s.completed_at,s.created_at)>=l.at) AS statement,
        (SELECT min(m.submitted_at AT TIME ZONE 'UTC') FROM merchant_applications m
          WHERE (m.contact_id=l.id OR m.deal_id IN (SELECT id FROM their_deals WHERE lead_id=l.id)) AND m.submitted_at AT TIME ZONE 'UTC'>=l.at) AS application,
        (SELECT min(m.approved_at AT TIME ZONE 'UTC') FROM merchant_applications m
          WHERE (m.contact_id=l.id OR m.deal_id IN (SELECT id FROM their_deals WHERE lead_id=l.id)) AND m.approved_at AT TIME ZONE 'UTC'>=l.at) AS approved,
        EXISTS (SELECT 1 FROM their_deals d WHERE d.lead_id=l.id AND d.mid IS NOT NULL) AS boarded,
        (SELECT min(s.date::date)::timestamp AT TIME ZONE 'America/New_York' FROM their_deals d JOIN mid_daily_stats s ON s.deal_id=d.id AND s.mid=d.mid
          WHERE d.lead_id=l.id AND s.tx_count>0 AND s.date ~ '^\\d{4}-\\d{2}-\\d{2}$' AND s.date::date >= (l.at AT TIME ZONE 'America/New_York')::date) AS settled
      FROM leads l
    )
    SELECT count(*)::int AS leads, count(*) FILTER (WHERE boarded)::int AS boarded_count, NULL::float AS boarded_minutes,
      ${(["replied", "booked", "showed", "statement", "application", "approved", "settled"] as const).map(step =>
        `count(${step})::int AS ${step}_count, percentile_cont(0.5) WITHIN GROUP (ORDER BY greatest(0,extract(epoch FROM ${step}-at))/60) FILTER (WHERE ${step} IS NOT NULL) AS ${step}_minutes`).join(",\n      ")},
      (SELECT count(DISTINCT lead_id)::int FROM appointments WHERE start_time<now() AND status NOT IN ('showed','no_show','canceled')) AS without_result,
      EXISTS (SELECT 1 FROM ghl_appointment_state) AS booked_kept,
      EXISTS (SELECT 1 FROM ghl_appointment_state WHERE status IN ('showed','no_show')) AS showed_kept,
      EXISTS (SELECT 1 FROM statement_upload_commands WHERE document_id IS NOT NULL) AS statement_kept,
      EXISTS (SELECT 1 FROM merchant_applications WHERE submitted_at IS NOT NULL) AS application_kept,
      EXISTS (SELECT 1 FROM merchant_applications WHERE approved_at IS NOT NULL) AS approved_kept,
      EXISTS (SELECT 1 FROM deals WHERE nullif(btrim(mid),'') IS NOT NULL) AS boarded_kept,
      EXISTS (SELECT 1 FROM mid_daily_stats WHERE tx_count>0) AS settled_kept
    FROM reached`, [days, service]);
  const minutes = (value: unknown) => value === null || value === undefined ? null : Math.round(Number(value));
  return {
    days, asOf: new Date().toISOString(), leads: row.leads, appointmentsWithoutResult: row.without_result,
    steps: (Object.keys(SCORECARD_STEPS) as ScorecardStep[]).map(key => {
      const kept = key === "replied" || row[`${key}_kept`] === true;
      return { key, count: kept ? row[`${key}_count`] : null, medianMinutes: kept ? minutes(row[`${key}_minutes`]) : null };
    }),
  };
}
