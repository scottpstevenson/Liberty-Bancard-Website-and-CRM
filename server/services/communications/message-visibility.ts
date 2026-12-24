import {sql,type SQL} from 'drizzle-orm';
import {parseInboxSourceIdentity} from '../../storage/inbox';
import {WorkCommandError} from '../work-item-command';
/** An additional content fence. Existing contact/deal ownership is still
 * required; an explicit message share never grants record ownership. */
export async function assertTimelineVisibility(executor:{execute:(query:SQL)=>Promise<any>},contactId:number|null,eventId:number,actorId:string){
 const result=await executor.execute(sql`SELECT e.id FROM communication_events e
  WHERE e.id=${eventId} AND e.contact_id IS NOT DISTINCT FROM ${contactId}
  AND ${communicationVisibilityPredicate(sql`e`,actorId)} FOR SHARE OF e`);
 if(!result.rows?.length)throw new WorkCommandError('Message unavailable',404);
}
export async function assertInboxVisibility(executor:{execute:(query:SQL)=>Promise<any>},key:string,actorId:string){
 const source=parseInboxSourceIdentity(key);
 const result=await executor.execute(sql`SELECT i.id,i.contact_id FROM inbox_items i JOIN users p ON p.id=${actorId}
  WHERE coalesce(i.source_namespace,'legacy')=${source.sourceNamespace} AND i.source_item_id=${source.sourceItemId}
  AND p.account_state='active' AND p.role IN ('admin','manager','agent')
  AND (coalesce(i.source_projection->>'visibility','Team')<>'Restricted' OR p.role='admin' OR i.owner_id=p.id
   OR coalesce(i.source_projection->'allowedUserIds','[]'::jsonb) ? p.id)`);
 if(!result.rows?.length)throw new WorkCommandError('Message unavailable',404);
 // Direct reads and generic commands (including replays) must recheck the original mailbox.
 if(source.sourceNamespace==='timeline'||source.sourceNamespace==='canonical:local'){
  const format=source.sourceNamespace==='timeline'?/^([1-9]\d{0,9})$/:/^event:([1-9]\d{0,9})$/;
  const eventId=Number(format.exec(source.sourceItemId)?.[1]);
  if(!Number.isSafeInteger(eventId)||eventId<1||eventId>2147483647)throw new WorkCommandError('Message unavailable',404);
  await assertTimelineVisibility(executor,result.rows[0].contact_id,eventId,actorId);
 }
}
export function communicationVisibilityPredicate(event:SQL,actorId:string|SQL):SQL {
 return sql`EXISTS(SELECT 1 FROM users viewer WHERE viewer.id=${actorId} AND viewer.account_state='active'
  AND viewer.role IN ('admin','manager','agent')
  AND (coalesce(${event}.provider,'')<>'gmail' OR viewer.role='admin' AND lower(viewer.email)='scott@libertybancard.com')
  AND (coalesce(${event}.metadata->>'visibility','Team')<>'Restricted' OR viewer.role='admin'
   OR coalesce(${event}.metadata->'allowedUserIds','[]'::jsonb) ? viewer.id))`;
}
export function communicationVisibility(row:{provider?:string|null;metadata?:unknown}):'Team'|'Restricted'{
 return row.provider==='gmail'||(row.metadata as any)?.visibility==='Restricted'?'Restricted':'Team';
}

/** The same retained attempt scope is used by sent list, totals, export and body. */
export function sentVisibilityFacts(source:SQL,id:SQL,actorId:string):SQL {
 return sql`SELECT coalesce(bool_or(observation.provider='gmail' OR observation.metadata->>'visibility'='Restricted'),${source}='seed') AS restricted,
  coalesce(bool_and(${communicationVisibilityPredicate(sql`observation`,actorId)}),true) AS allowed
  FROM (
   SELECT metadata,provider FROM communication_events WHERE ${source}='sequence'
    AND metadata#>>'{sfp,sendId}'=${id}::text
   UNION ALL SELECT metadata,'ghl'::text FROM outbound_messages WHERE ${source}='campaign' AND id=${id}
  ) observation`;
}
