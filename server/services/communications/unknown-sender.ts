import {and,sql} from 'drizzle-orm';
import {db} from '../../db';
import {parseInboxSourceIdentity} from '../../storage/inbox';
import {canonicalInboundMessageIdentity} from '../ghl-inbound-effects';
import {auditChange} from '../audit-change';
import {WorkCommandError,type WorkActor} from '../work-item-command';
import {ghlEmailHeaders} from '../ghl-message-normalization';
import {isOptOutMessage} from './opt-out-text';
/**
 * Messages from a sender the CRM cannot match to one live contact. They are kept as unlinked Inbox items that only
 * administrators and managers can read, until one of them links the message to a contact. No contact is guessed or created,
 * and storing or linking a message never replies, sends or calls a provider.
 */
type Unmatched='not_found'|'ambiguous_contact'|'archived';
const text=(value:unknown,max=254)=>typeof value==='string'&&value.trim()?value.trim().slice(0,max):null;
export async function storeUnknownSenderMessage(input:{payload:Record<string,any>;state:string;channel:'sms'|'email'|'voicemail'|null;locationId?:string}){
 const {payload,channel,locationId}=input;
 // Only this workspace's own location, a supported text channel and a real unmatched sender are kept.
 if(!channel||!locationId||(payload.locationId&&payload.locationId!==locationId)||!['not_found','ambiguous_contact','archived'].includes(input.state))return {stored:false as const};
 const identity=canonicalInboundMessageIdentity(payload),received=new Date(payload.dateAdded??payload.timestamp??Date.now());
 const from=typeof payload.from==='object'?payload.from?.email??payload.from?.phone:payload.from;
 const name=text(payload.contactName)??text(payload.fullName)??text([payload.firstName,payload.lastName].filter(v=>typeof v==='string').join(' '));
 const email=channel==='email'?ghlEmailHeaders(payload):null;
 const address=email?email.senderAddress??null:text(from)??text(payload.phone);
 const projection={source:`ghl_${channel}`,provider:'ghl',accountId:locationId,subject:email?email.subject??null:text(payload.subject,512),sender:email?.senderName??name??address,senderAddress:address,
  unknownSender:input.state as Unmatched,providerContactId:text(payload.contactId),...(channel==='voicemail'?{durationSeconds:Number(payload.duration)||null,hasRecording:!!payload.mediaUrl}:{}),visibility:'Team',observedAt:new Date().toISOString()};
 const result=await db.execute(sql`INSERT INTO inbox_items(source_namespace,source_item_id,source_item_type,provider_conversation_id,source_body,source_received_at,source_projection)
  VALUES(${`ghl:${encodeURIComponent(locationId)}`},${`message:${identity.key.startsWith('msg:')?encodeURIComponent(identity.key.slice(4)):identity.key}`},${channel},${text(payload.conversationId)},
   ${typeof payload.body==='string'?payload.body.slice(0,20_000):''},${Number.isFinite(received.getTime())?received.toISOString():new Date().toISOString()}::timestamptz,${JSON.stringify(projection)}::jsonb)
  ON CONFLICT DO NOTHING RETURNING id`) as any;
 return {stored:true as const,duplicate:!result.rows.length};
}
export async function readInboxProjection(sourceKey:string){
 const id=parseInboxSourceIdentity(sourceKey);
 const {rows:[row]}=await db.execute(sql`SELECT version,source_projection AS projection FROM inbox_items WHERE coalesce(source_namespace,'legacy')=${id.sourceNamespace} AND source_item_id=${id.sourceItemId}`) as any;
 return row as {version:number;projection:Record<string,any>|null}|undefined;
}
/** Which unlinked messages can be opened. Callers check for an administrator or manager first; every other source stays closed. */
export function unlinkedDetailAccess(sourceKey:string,channel:string|null,locationId?:string){
 const provider=!!locationId&&sourceKey.startsWith(`ghl:${encodeURIComponent(locationId)}::message:`);
 if(channel==='email'&&(provider||/^audit:local::email:[1-9]\d*$/.test(sourceKey)))return 'unlinked_email_read' as const;
 if(channel==='ghl_chat'&&provider)return 'unlinked_chat_read' as const;
 if((channel==='sms'||channel==='voicemail')&&provider)return 'unlinked_message_read' as const;
 return 'unmapped_contact' as const;
}
const LINKABLE=/^(ghl:.+|audit:local)$/;
/** Explicit human link. The caller has already checked the role and the target contact; both are re-read under lock here. */
export async function linkUnknownSender(input:{actor:WorkActor;sourceKey:string;contactId:number;expectedVersion:number}){
 const identity=parseInboxSourceIdentity(input.sourceKey);
 if(!LINKABLE.test(identity.sourceNamespace))throw new WorkCommandError('This message is linked from its own record.',409);
 return db.transaction(async tx=>{
  const one=async(query:ReturnType<typeof sql>)=>((await tx.execute(query)) as any).rows;
  const [actor]=await one(sql`SELECT id,email,role,account_version FROM users WHERE id=${input.actor.id} AND account_state='active' AND auth_epoch=${input.actor.authEpoch} FOR SHARE`);
  if(!actor||!['admin','manager'].includes(actor.role)||(input.actor.accountVersion!==undefined&&actor.account_version!==input.actor.accountVersion))throw new WorkCommandError('Message unavailable',404);
  const [contact]=await one(sql`SELECT id FROM contacts WHERE id=${input.contactId} AND archived_at IS NULL AND record_class='production' FOR UPDATE`);
  if(!contact)throw new WorkCommandError('That contact is not available. Choose another.',404);
  const [item]=await one(sql`SELECT id,version,contact_id,source_namespace,source_projection->>'providerContactId' AS sender_key FROM inbox_items
   WHERE coalesce(source_namespace,'legacy')=${identity.sourceNamespace} AND source_item_id=${identity.sourceItemId} FOR UPDATE`);
  if(!item)throw new WorkCommandError('Message unavailable',404);
  if(item.contact_id===contact.id)return {linked:0,contactId:contact.id as number,optOuts:0,replayed:true};
  if(item.contact_id!==null||Number(item.version)!==input.expectedVersion)throw new WorkCommandError('This message changed. Reload it, then link it again.',409);
  // Other unlinked messages from the same provider sender belong to the same person, so they are linked together.
  const messages=await one(sql`SELECT id,source_item_id,source_item_type,source_body FROM inbox_items WHERE contact_id IS NULL AND ${and(sql`source_namespace=${item.source_namespace}`,
   item.sender_key?sql`(id=${item.id} OR source_projection->>'providerContactId'=${item.sender_key})`:sql`id=${item.id}`)} ORDER BY id FOR UPDATE`);
  // A stop request must hold as soon as we know who sent it. It is saved in the same transaction; if it fails, nothing is linked.
  let optOuts=0;
  const {applyConsentCommand}=await import('../consent-authority');
  for(const message of messages)if(['sms','email'].includes(message.source_item_type)&&isOptOutMessage(message.source_body??'')){
   const channels=message.source_item_type==='sms'?['sms','automated_phone'] as const:['email'] as const;
   const occurrence=String(message.source_item_id).replace(/^message:/,'');
   for(const channel of channels)await applyConsentCommand({subject:{type:'contact',id:contact.id},kind:'opt_out',channel,purpose:'outreach',eventNamespace:'ghl_inbound_message',
    eventKey:`${contact.id}:${message.source_item_type}:${occurrence}:${channel}`,source:'inbox_unknown_sender_link',actorId:actor.id,evidence:{channel:message.source_item_type,withdrawalChannel:channel,inboxItemId:message.id}},{transaction:tx,beforeWrite:async()=>{}});
   optOuts++;
  }
  const ids=messages.map((m:any)=>m.id);
  await tx.execute(sql`UPDATE inbox_items SET contact_id=${contact.id},version=version+1,updated_at=now(),
   source_projection=coalesce(source_projection,'{}'::jsonb)||jsonb_build_object('linkedByUserId',${actor.id}::text,'linkedAt',clock_timestamp())
   WHERE id IN (${sql.join(ids.map((id:number)=>sql`${id}`),sql`,`)}) AND contact_id IS NULL`);
  await auditChange({userId:actor.id,action:'inbox_sender_linked',entityType:'contact',entityId:contact.id,actorType:'user',actorId:actor.id,
   details:{inboxItemIds:ids,count:ids.length,optOuts}},tx);
  return {linked:ids.length,contactId:contact.id as number,optOuts,replayed:false};
 });
}
