import {pool} from "../../db";

// Only expose retained local receipt references. Never return mailbox addresses,
// provider payloads or provider credentials through the contact timeline.
export async function timelineWork(contactId:number, ids:number[]) {
  if (!ids.length) return new Map();
  const {rows}=await pool.query(`
    SELECT e.id, array_agg(DISTINCT r.provider_event_id ORDER BY r.provider_event_id) AS refs,
      (SELECT result->>'taskId' FROM inbox_action_receipts WHERE item_id=i.id AND result->>'taskId' IS NOT NULL ORDER BY created_at LIMIT 1) AS task
    FROM communication_events e
    JOIN crm_communication_identity_links l ON l.canonical_event_id=e.id
    JOIN crm_communication_receipts r ON r.id=l.observation_id
    JOIN crm_communication_accounts a ON a.source=r.source AND a.account_id=r.account_id AND a.state='active'
    LEFT JOIN inbox_items i ON i.source_namespace='timeline' AND i.source_item_id=e.id::text AND i.contact_id=e.contact_id
    WHERE e.id=ANY($1::int[]) AND e.contact_id=$2 AND e.direction='inbound' AND e.channel='email'
      AND r.direction='inbound' AND r.kind='message' AND r.source='gmail'
      AND (r.provider_event_id='canonical:'||e.id OR r.provider_event_id ~ '^gmail-evidence:[0-9]+$')
    GROUP BY e.id,i.id
    HAVING count(DISTINCT (r.account_id,r.provider_message_id))=1
      AND bool_or(r.provider_event_id LIKE 'gmail-evidence:%') AND bool_or(r.provider_event_id='canonical:'||e.id)
  `,[ids,contactId]);
  return new Map(rows.map(r=>[Number(r.id),{references:r.refs,taskId:r.task?Number(r.task):null}]));
}
