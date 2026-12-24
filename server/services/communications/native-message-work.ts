import {sql} from 'drizzle-orm';
import {db} from '../../db';
import type {NativeMessageWork} from '@shared/native-mailbox-work';
/** Call only AFTER the native mailbox's own account authorization. Identity
 * comes from durable exact source/account/message links, never sender/subject. */
export async function readNativeMessageWork(source:'gmail'|'sales',account:string,ids:string[]){
 const result=new Map<string,NativeMessageWork>();if(!ids.length)return result;
 const found=await db.execute<any>(sql`
  WITH identities AS (
   SELECT DISTINCT r.provider_message_id,r.native_thread_id,e.id AS event_id,e.contact_id
   FROM crm_communication_receipts r JOIN crm_communication_identity_links l ON l.observation_id=r.id
   JOIN communication_events e ON e.id=l.canonical_event_id
   WHERE r.source=${source} AND r.account_id=${account} AND r.provider_message_id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)})
  ), exact AS (
   SELECT provider_message_id,min(contact_id) contact_id FROM identities
   GROUP BY provider_message_id HAVING count(DISTINCT contact_id)=1
  )
  SELECT x.provider_message_id,c.id AS contact_id,c.company_name,ARRAY(SELECT cc.company_id FROM contact_companies cc WHERE cc.contact_id=c.id) AS company_ids,nullif(trim(concat_ws(' ',c.first_name,c.last_name)),'') AS contact_name,w.deal_id,w.owner_id,w.department,w.status,
   CASE WHEN w.id IS NOT NULL THEN coalesce(w.source_namespace,'legacy')||'::'||w.source_item_id END AS work_key,
   latest.direction AS last_direction,latest.occurred_at AS last_at
  FROM exact x JOIN contacts c ON c.id=x.contact_id AND c.archived_at IS NULL
  LEFT JOIN LATERAL (
   SELECT i.* FROM inbox_items i JOIN audit_logs a ON i.source_namespace='audit:local' AND i.source_item_id='email:'||a.id::text
   WHERE i.contact_id=c.id AND EXISTS(SELECT 1 FROM identities identity WHERE identity.provider_message_id=x.provider_message_id AND a.details->>'communicationEventId'=identity.event_id::text)
   ORDER BY i.id LIMIT 1
  ) w ON true
  LEFT JOIN LATERAL (
   SELECT e.direction,r.occurred_at FROM crm_communication_receipts r
   JOIN crm_communication_identity_links l ON l.observation_id=r.id JOIN communication_events e ON e.id=l.canonical_event_id
   WHERE r.source=${source} AND r.account_id=${account} AND e.contact_id=c.id AND r.kind='message'
    AND (e.direction='inbound' OR e.direction='outbound' AND e.status IN ('sent','delivered','accepted'))
    AND (r.provider_message_id=x.provider_message_id OR r.native_thread_id IS NOT NULL AND r.native_thread_id IN (
     SELECT native_thread_id FROM identities WHERE provider_message_id=x.provider_message_id))
   ORDER BY r.occurred_at DESC,e.id DESC LIMIT 1
  ) latest ON true`);
 for(const row of resultRows(found))result.set(row.provider_message_id,{contactId:row.contact_id,company:row.company_name??'',companyIds:row.company_ids??[],contactName:row.contact_name??undefined,dealId:row.deal_id??null,workSourceKey:row.work_key??null,ownerId:row.owner_id??null,department:row.department??null,status:row.status??null,lastReplyDirection:row.last_direction??null,lastReplyAt:row.last_at?new Date(row.last_at).toISOString():null});
 return result;
}
const resultRows=(r:any):any[]=>r.rows??[];
