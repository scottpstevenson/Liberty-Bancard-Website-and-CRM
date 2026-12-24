import {sentVisibilityFacts} from './message-visibility';
import {sql} from 'drizzle-orm';
/** Shared SQL population for the dated sent list, totals and cursor export.
 * Native (source,id) is an attempt identity; observations never replace it. */
export function sentEmailPopulation(actor:{role:'admin'|'manager';id?:string}){
 return sql`
        SELECT CASE WHEN visibility.restricted THEN 'Restricted' ELSE 'Team' END AS visibility,receipt.id, receipt.source, receipt."contactId", receipt.recipient, receipt.sender,
          receipt.subject, receipt.status, receipt.rejection,
          to_char(receipt."sentAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sentAt", receipt."deliveredAt",
          least(receipt."openedAt", open_signal.observed_at) AS "openedAt",
          least(receipt."clickedAt", click_signal.observed_at) AS "clickedAt",
          to_char(receipt."bouncedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "bouncedAt", to_char(receipt."repliedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "repliedAt",
          CASE WHEN ${actor.role === "admin"} THEN receipt."salesMessageId" ELSE NULL END AS "salesMessageId",
          receipt."groupName", receipt.step, receipt.sort_time, receipt.owner, receipt.queue_id,
          CASE WHEN receipt.source='sequence' THEN (
            SELECT jsonb_build_object('intentKey',l.idempotency_key,'sequenceId',l.sequence_id,'enrollmentId',l.sequence_enrollment_id,
              'stepOrder',l.step_order,'providerMessageId',l.provider_message_id,'senderAccount',l.from_address,
              'packageVersionId',coalesce(e.metadata#>>'{canonicalRelease,binding,packageVersionId}',e.metadata#>>'{canonicalRelease,packageVersionId}'),
              'revisionEvidence',coalesce(e.metadata#>>'{canonicalRelease,binding,contentHash}',e.metadata#>>'{canonicalRelease,contentHash}'),'variant',to_jsonb(l)->>'variant')
            FROM outbound_send_log l LEFT JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id WHERE l.id=receipt.id)
          WHEN receipt.source='campaign' THEN (
            SELECT jsonb_build_object('campaignId',m.campaign_id,'stepId',m.step_id,'providerMessageId',m.ghl_message_id,
              'revisionEvidence',m.metadata->>'contentRevision','variant',m.metadata->>'variant') FROM outbound_messages m WHERE m.id=receipt.id)
          ELSE jsonb_build_object('source','staff_test','receiptId',receipt.id) END AS lineage,
          to_char(receipt.sort_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "sortTime"
        FROM (
          SELECT l.id, 'sequence'::text AS source, l.contact_id AS "contactId",
            l.to_address AS recipient, l.from_address AS sender, l.subject, l.status,
            coalesce(l.sent_at, l.failed_at, l.created_at) AS sort_time,
            l.sent_at AS "sentAt", l.delivered_at AS "deliveredAt",
            provider_engagement.opened_at AS "openedAt", provider_engagement.clicked_at AS "clickedAt",
            CASE WHEN l.status = 'bounced' THEN l.failed_at END AS "bouncedAt",
            (SELECT max(e.created_at) AT TIME ZONE 'UTC' FROM communication_events e
              WHERE e.contact_id = l.contact_id AND e.direction = 'inbound' AND e.channel = 'email'
                AND e.automation_stop_reason = 'sfp_sales_reply'
                AND e.metadata->'sfp'->>'sendId' = l.id::text) AS "repliedAt",
            (SELECT e.metadata->'sfp'->>'salesMessageId' FROM communication_events e
              WHERE e.contact_id=l.contact_id AND e.direction='inbound' AND e.channel='email'
                AND e.automation_stop_reason='sfp_sales_reply' AND e.metadata->'sfp'->>'sendId'=l.id::text
                AND e.metadata->'sfp'->>'salesMessageId' IS NOT NULL ORDER BY e.created_at DESC,e.id DESC LIMIT 1) AS "salesMessageId",
            CASE WHEN l.idempotency_key LIKE 'sales-inbox:%' THEN 'Sales Inbox' ELSE s.name END AS "groupName",
            l.step_order AS step, s.created_by AS owner, NULL::text AS rejection, l.smtp_receipt->>'queueId' AS queue_id
          FROM outbound_send_log l
          LEFT JOIN follow_up_sequences s ON s.id = l.sequence_id
          LEFT JOIN LATERAL (
            SELECT min(receipt.occurred_at) FILTER (WHERE receipt.kind='open') AS opened_at,
              min(receipt.occurred_at) FILTER (WHERE receipt.kind='click') AS clicked_at
            FROM cro07_receipt_exposures x JOIN cro07_verified_outcomes receipt ON receipt.exposure_id=x.id
            WHERE x.outbound_log_id=l.id AND receipt.receipt_kind='signed_provider' AND receipt.kind IN ('open','click')
          ) provider_engagement ON true
          WHERE l.channel IN ('email_gmail', 'email_ghl', 'email_smtp')
            AND l.idempotency_key NOT LIKE 'scott-gmail:%'
            AND (l.sent_at IS NOT NULL OR l.status IN ('sent', 'delivered', 'bounced', 'failed', 'complained')
              OR l.status = 'dispatching')

          UNION ALL

          SELECT m.id, 'campaign'::text, m.contact_id, m.to_email, NULL::text,
            coalesce(m.personalized_subject, m.subject), coalesce(m.status, 'unknown'),
            coalesce(m.sent_at, m.created_at) AT TIME ZONE 'UTC', m.sent_at AT TIME ZONE 'UTC',
            NULL::timestamptz, m.opened_at AT TIME ZONE 'UTC', NULL::timestamptz, m.bounced_at AT TIME ZONE 'UTC',
            m.replied_at AT TIME ZONE 'UTC', NULL::text, c.name, NULL::integer, c.created_by, NULL::text, NULL::text
          FROM outbound_messages m
          LEFT JOIN campaigns c ON c.id = m.campaign_id
          WHERE m.channel = 'email' AND m.to_email IS NOT NULL
            AND (m.sent_at IS NOT NULL OR m.status IN ('sent', 'delivered', 'opened', 'clicked', 'replied', 'bounced', 'failed', 'complained'))
            AND coalesce(m.sent_at, m.created_at) IS NOT NULL

          ${actor.role === "admin" ? sql`
            UNION ALL
            SELECT e.id, 'seed'::text, NULL::integer, e.recipient, e.sender,
              e.subject, CASE WHEN r.value ? 'bouncedAt' THEN 'bounced' ELSE 'sent' END,
              e.sent_at, e.sent_at, NULL::timestamptz,
              (r.value->>'openedAt')::timestamptz, (r.value->>'clickedAt')::timestamptz,
              (r.value->>'bouncedAt')::timestamptz, (r.value->>'replyReceivedAt')::timestamptz,
              NULL::text, 'SFP staff test'::text, e.step, NULL::text, r.value->>'rejection', e.smtp_receipt->>'queueId'
            FROM sfp_seed_sent_emails e
            LEFT JOIN LATERAL (SELECT jsonb_strip_nulls(jsonb_build_object(
                'openedAt',min(x.value->>'openedAt'),'clickedAt',min(x.value->>'clickedAt'),
                'bouncedAt',min(x.value->>'bouncedAt'),'replyReceivedAt',min(x.value->>'replyReceivedAt'),
                'rejection',max(x.value->>'rejection'))) AS value
              FROM system_settings x WHERE starts_with(x.key,'sfp_seed_test_receipt:')
                AND x.value->>'occurrenceId'=e.occurrence_id::text) r ON true
          ` : sql``}
        ) receipt
        CROSS JOIN LATERAL (${sentVisibilityFacts(sql`receipt.source`,sql`receipt.id`,actor.id??'')}) visibility
        LEFT JOIN email_engagement_signals open_signal ON open_signal.source=receipt.source
          AND open_signal.message_id=receipt.id AND open_signal.signal='open'
        LEFT JOIN email_engagement_signals click_signal ON click_signal.source=receipt.source
          AND click_signal.message_id=receipt.id AND click_signal.signal='click'
        WHERE visibility.allowed
`;
}
export const sentEmailSummary=sql`count(*)::int AS attempts,count(DISTINCT lower(recipient))::int AS recipients,
 count(*) FILTER(WHERE "sentAt" IS NOT NULL)::int AS accepted,
 count(*) FILTER(WHERE "deliveredAt" IS NOT NULL OR status='delivered')::int AS delivered,
 count(*) FILTER(WHERE status='failed')::int AS failed,
 count(*) FILTER(WHERE "bouncedAt" IS NOT NULL OR status='bounced')::int AS bounced,
 count(*) FILTER(WHERE "repliedAt" IS NOT NULL)::int AS replied_attempts,
 count(DISTINCT lower(recipient)) FILTER(WHERE "repliedAt" IS NOT NULL)::int AS replied_recipients,
 count(*) FILTER(WHERE status='dispatching' AND "sentAt" IS NULL)::int AS uncertain,
 count(*) FILTER(WHERE "sentAt" IS NOT NULL AND "deliveredAt" IS NULL AND status<>'delivered')::int AS delivery_unobserved`;
/** Dated report totals and a drill/export page share one PostgreSQL snapshot. */
export function sentEmailPageWithTotals(population:ReturnType<typeof sql>,filters:ReturnType<typeof sql>,before:ReturnType<typeof sql>,limit:number){
 return sql`WITH filtered AS MATERIALIZED(SELECT * FROM (${population}) receipt ${filters})
  SELECT statement_timestamp() AS "asOf",(SELECT row_to_json(t) FROM (SELECT ${sentEmailSummary} FROM filtered) t) AS population,
   (SELECT coalesce(json_agg(page),'[]'::json) FROM (SELECT * FROM filtered receipt WHERE TRUE ${before}
     ORDER BY receipt.sort_time DESC,receipt.source DESC,receipt.id DESC LIMIT ${limit}) page) AS items`;
}
